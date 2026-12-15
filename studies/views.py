import hmac
import logging
from io import BytesIO

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.http import FileResponse, HttpResponse, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST, require_http_methods
from PIL import Image

from . import explanations, guardrails, inference
from .crypto import login_id, recovery_code, seal, unseal
from .models import Profile, Study

logger = logging.getLogger(__name__)


def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def csrf_failure(request, reason=""):
    return error("Security token expired. Refresh and try again.", 403)


def limited(key, count):
    cache.add(key, 0, timeout=60)
    return cache.incr(key) > count


@require_GET
def index(request):
    return FileResponse((settings.BASE_DIR / "frontend/dist/index.html").open("rb"), content_type="text/html")


@require_GET
@ensure_csrf_cookie
def session(request):
    return session_info(request)


def session_info(request, **extra):
    email = None
    if request.user.is_authenticated:
        email = unseal(f"email:{request.user.pk}", request.user.profile.email)
    return JsonResponse({**extra, "email": email, "ai": explanations.provider() if email else None,
                         "guardrails": bool(guardrails.policy_id()), "ready": settings.MODEL_PATH.is_file()})


def reset_password(request):
    email = request.POST.get("email", "").strip().lower()
    code = request.POST.get("code", "").strip().replace("-", "").upper()
    invalid = error("Check the email and recovery code, or contact the administrator.")
    if not code.isascii() or len(code) != 32 or not email or len(email) > 254:
        return invalid
    user = User.objects.filter(username=login_id(email), is_active=True).first()
    if not user or not user.has_usable_password() or not hmac.compare_digest(
        code, recovery_code(user).replace("-", "")
    ):
        return invalid
    password = request.POST.get("password", "")
    if not password or len(password) > 256 or password != request.POST.get("confirm"):
        return error("Enter matching passwords of up to 256 characters.")
    try:
        user.email = email  # Used for similarity validation only.
        validate_password(password, user)
    except ValidationError as exc:
        return error(exc.messages[0])
    old_hash = user.password
    user.set_password(password)
    # Consume the credential atomically, even on concurrent reset requests.
    if not User.objects.filter(pk=user.pk, password=old_hash, is_active=True).update(password=user.password):
        return invalid
    return JsonResponse({"recovery_code": recovery_code(user)})


@require_POST
def account(request, action):
    if action == "logout":
        logout(request)
        return session_info(request)
    if action not in ("login", "register", "reset", "recovery"):
        return error("Unknown action.", 404)
    if limited("auth:" + request.META["REMOTE_ADDR"], 12):
        return error("Too many attempts. Try again in a minute.", 429)
    if action == "reset":
        return reset_password(request)
    if action == "recovery":
        if not request.user.is_authenticated:
            return error("Sign in again to view your code.", 401)
        current = request.POST.get("password", "")
        if not current or len(current) > 256 or not request.user.check_password(current):
            return error("Check your current password.")
        return JsonResponse({"recovery_code": recovery_code(request.user)})
    email = request.POST.get("email", "").strip().lower()
    password = request.POST.get("password", "")
    if not password or len(password) > 256 or len(email) > 254:
        return error("Check your email and password.")
    try:
        validate_email(email)
        username = login_id(email)
        if action == "register":
            validate_password(password, User(email=email))
            with transaction.atomic():
                user = User.objects.create_user(username=username, password=password)
                Profile.objects.create(user=user, email=seal(f"email:{user.pk}", email))
        else:
            user = authenticate(request, username=username, password=password)
            if user is None:
                return error("Incorrect email or password.", 401)
    except ValidationError as exc:
        return error(exc.messages[0])
    except IntegrityError:
        return error("Unable to create this account. Try signing in instead.")
    login(request, user)
    request.session.set_expiry(1209600 if request.POST.get("remember") == "yes" else 0)
    if action == "register":
        return session_info(request, recovery_code=recovery_code(user))
    return session_info(request)


@require_GET
def sample(request, index):
    if not 0 <= index < len(inference.SAMPLES):
        return error("Unknown sample.", 404)
    image = inference.read_image(inference.sample_path(index))
    image.thumbnail((640, 480))
    data = BytesIO()
    image.save(data, format="JPEG", quality=90)
    return HttpResponse(data.getvalue(), content_type="image/jpeg")


@require_POST
def analyze(request):
    sample_id = request.POST.get("sample")
    signed_in = request.user.is_authenticated
    if not signed_in and sample_id is None:
        return error("Sign in to upload images.", 401)
    if not settings.MODEL_PATH.is_file():
        return error("The ViT-Small checkpoint is missing. Set VIT_WEIGHTS on the server.", 503)
    if limited("analysis:" + request.META["REMOTE_ADDR"], 30):
        return error("Analysis limit reached. Try again in a minute.", 429)
    if sample_id is not None:
        if sample_id not in map(str, range(len(inference.SAMPLES))):
            return error("Unknown sample.")
    else:
        upload = request.FILES.get("image")
        if not upload or upload.size > settings.MAX_IMAGE_BYTES:
            return error("Choose a JPEG or PNG up to 10 MB.")
        try:
            image = inference.read_image(upload)
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            return error("Use a valid still JPEG or PNG, at least 32 pixels per side and up to 16 megapixels.")
    try:
        if sample_id is None:
            summary, images = inference.analyze(image)
        else:
            summary, images = inference.analyze_sample(int(sample_id))
    except Exception:
        logger.exception("Local inference failed")
        return error("Analysis failed. Check the model and server dependencies.", 503)

    if not signed_in:
        return JsonResponse({**summary, **images, "id": None, "created": None})
    row = Study(owner=request.user)
    context = f"{request.user.pk}:{row.pk}"
    row.summary = seal(context + ":summary", summary)
    row.images = seal(context + ":images", images)
    row.save()
    return JsonResponse({**summary, **images, "id": row.pk,
                         "created": row.created})


@require_GET
def history(request):
    if not request.user.is_authenticated:
        return error("Please sign in again.", 401)
    rows = Study.objects.filter(owner=request.user).only("id", "created", "summary")
    return JsonResponse({"studies": [
        {"id": row.pk, "created": row.created,
         **unseal(f"{request.user.pk}:{row.pk}:summary", row.summary)}
        for row in rows
    ]})


@require_http_methods(["GET", "DELETE", "POST"])
def study(request, pk):
    if not request.user.is_authenticated:
        return error("Please sign in again.", 401)
    row = Study.objects.filter(owner=request.user, pk=pk).first()
    if row is None:
        return error("Analysis not found.", 404)
    if request.method == "DELETE":
        row.delete()
        return JsonResponse({"deleted": True})

    context = f"{request.user.pk}:{pk}"
    summary = unseal(context + ":summary", row.summary)
    saved = unseal(context + ":ai", row.explanation) if row.explanation else {}
    if isinstance(saved, str):  # Old encrypted strings were always OpenAI results.
        saved = {"OpenAI": saved}
    provider = explanations.provider()
    # Keep previous one-off explanations readable without conflating them with chats.
    chats = saved.get("chats", {})
    name = provider or next(iter(chats), None)
    turns = chats.get(name, [])
    intro = saved.get(name)
    policy = guardrails.policy_id()
    if request.method == "GET":
        old_provider = name if intro else next((p for p in ("Gemini", "OpenAI") if p in saved), None)
        visible = [{"question": t["question"], "answer": t["answer"]} for t in turns]
        return JsonResponse({"id": pk, "created": row.created, "explanation": saved.get(old_provider),
                             "provider": old_provider, "turns": visible, "chat_provider": name,
                             **summary, **unseal(context + ":images", row.images)})
    if not provider:
        return error("AI chat is not configured. The local summary is available.", 503)
    if request.POST.get("provider") != provider:
        return error("The chat provider changed. Refresh the page and try again.", 409)
    question = request.POST.get("question", "").strip()
    if not question or len(question) > 2000:
        return error("Enter a question of up to 2,000 characters.")
    conflict = "This conversation changed. Reopen the analysis from History to continue."
    if request.POST.get("turn_count") != str(len(turns)):
        return error(conflict, 409)
    if limited(f"ai:{request.user.pk}", 10):
        return error("Chat limit reached. Try again in a minute.", 429)
    if request.POST.get("guardrails") != "bedrock":
        return error("Chat now uses Amazon Bedrock Guardrails. Refresh before sending.", 409)

    # Earlier conversations remain readable, but unreviewed messages and legacy
    # one-off explanations must not be forwarded to an external model.
    recent = [t for t in turns[-explanations.CONTEXT_TURNS:] if policy and t.get("policy") == policy]
    try:
        guardrails.check(question, "INPUT")
        answer = explanations.reply(summary, question, recent)
        guardrails.check(answer, "OUTPUT")
    except guardrails.Blocked as exc:
        if exc.source == "INPUT":
            return error("Bedrock blocked this question. Remove personal details and ask about "
                         "the research results. Avoid requests for personal diagnosis or treatment.", 422)
        return error("Bedrock withheld the reply. Try a general question about the scores or heatmap.", 422)
    except guardrails.Unavailable:
        return error("Bedrock could not complete the safety check. This exchange was not saved. "
                     "Please try again later.", 503)
    except explanations.ExplanationError as exc:
        return error(str(exc), 502)

    turn = {"question": question, "answer": answer}
    chats[provider] = [*turns, {**turn, "policy": policy}]
    saved["chats"] = chats
    # Compare-and-swap after the network call so a concurrent tab cannot lose a turn.
    updated = Study.objects.filter(pk=pk, owner=request.user, explanation=row.explanation).update(
        explanation=seal(context + ":ai", saved)
    )
    if not updated:
        return error(conflict, 409)
    return JsonResponse(turn)
