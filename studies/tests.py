import json
from io import BytesIO
from pathlib import Path
from unittest import skipUnless
from unittest.mock import patch

from cryptography.exceptions import InvalidTag
from django.conf import settings
from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from PIL import Image

from .crypto import seal, unseal
from .inference import sample_path
from .models import Study

SUMMARY = {"scores": [["Polyps", 0.8], ["Normal cecum", 0.2]], "focus": "Middle left"}
IMAGES = {"original": "private image", "overlay": "private overlay"}
CREDENTIALS = {"email": "researcher@example.org", "password": "Study-Test-34891!"}


@override_settings(MODEL_PATH=Path(__file__), OPENAI_API_KEY="", GEMINI_API_KEY="",
                   BEDROCK_REGION="eu-north-1", BEDROCK_GUARDRAIL_ID="testid", BEDROCK_GUARDRAIL_VERSION="1")
class WorkspaceTests(TestCase):
    def setUp(self):
        cache.clear()
        sdk = patch("studies.guardrails.client")
        self.bedrock = sdk.start().return_value.apply_guardrail
        self.addCleanup(sdk.stop)
        self.bedrock.return_value = {"action": "NONE"}

    def register(self, client=None, **changes):
        response = (client or self.client).post("/api/auth/register", {**CREDENTIALS, **changes})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def save_result(self):
        self.register()
        with patch("studies.inference.analyze_sample", return_value=(SUMMARY, IMAGES)):
            result = self.client.post("/api/analyze", {"sample": 0}).json()
        return "/api/studies/" + result["id"]

    def test_signup_login_logout(self):
        self.assertEqual(self.register()["email"], CREDENTIALS["email"])
        user = User.objects.get()
        self.assertFalse(user.email)
        self.assertNotIn(CREDENTIALS["email"], user.username)
        self.assertNotIn(CREDENTIALS["email"].encode(), user.profile.email)
        self.assertTrue(user.password.startswith("argon2$"))
        self.assertTrue(self.client.session.get_expire_at_browser_close())
        self.assertIsNone(self.client.post("/api/auth/logout").json()["email"])
        self.assertEqual(self.client.get("/api/studies").status_code, 401)
        response = self.client.post("/api/auth/login", {**CREDENTIALS, "password": "wrong"})
        self.assertEqual(response.status_code, 401)
        response = self.client.post("/api/auth/login", {**CREDENTIALS, "remember": "yes",
                                                        "email": CREDENTIALS["email"].upper()})
        self.assertEqual(response.json()["email"], CREDENTIALS["email"])
        self.assertFalse(self.client.session.get_expire_at_browser_close())

    def test_csrf(self):
        browser = Client(enforce_csrf_checks=True)
        browser.get("/api/session")
        self.assertEqual(browser.post("/api/auth/register", CREDENTIALS).status_code, 403)
        old = browser.cookies["csrftoken"].value
        self.assertEqual(browser.post("/api/auth/register", CREDENTIALS, HTTP_X_CSRFTOKEN=old).status_code, 200)
        self.assertNotEqual(old, browser.cookies["csrftoken"].value)

    def test_bad_registration(self):
        for bad in ({"email": "invalid"}, {"password": "12345678"}):
            self.assertEqual(self.client.post("/api/auth/register", {**CREDENTIALS, **bad}).status_code, 400)
        self.register()
        self.assertEqual(self.client.post("/api/auth/register", CREDENTIALS).status_code, 400)

    def test_demo_and_upload_policy(self):
        self.assertEqual(self.client.post("/api/analyze", {}).status_code, 401)
        self.assertEqual(self.client.post("/api/analyze", {"sample": -1}).status_code, 400)
        with patch("studies.inference.analyze_sample", return_value=(SUMMARY, IMAGES)):
            self.assertIsNone(self.client.post("/api/analyze", {"sample": 1}).json()["id"])
        self.assertFalse(Study.objects.exists())
        self.register()
        invalid = SimpleUploadedFile("bad.jpg", b"not jpeg")
        self.assertEqual(self.client.post("/api/analyze", {"image": invalid}).status_code, 400)
        data = BytesIO()
        Image.new("RGB", (60, 60)).save(data, "PNG")
        with patch("studies.inference.analyze", return_value=(SUMMARY, IMAGES)) as analyze:
            upload = SimpleUploadedFile("study.png", data.getvalue())
            self.assertEqual(self.client.post("/api/analyze", {"image": upload}).status_code, 200)
            self.assertEqual(analyze.call_args.args[0].size, (60, 60))

    def test_ownership_and_deletion(self):
        path = self.save_result()
        row = Study.objects.get()
        self.assertNotIn(b"Polyps", row.summary)
        self.assertNotIn(b"private image", row.images)
        self.assertEqual(self.client.get(path).json()["original"], IMAGES["original"])
        self.assertEqual(self.client.get("/api/studies").json()["studies"][0]["scores"], SUMMARY["scores"])
        self.assertEqual(self.client.post(path).status_code, 503)
        other = Client()
        self.register(other, email="second@example.org")
        self.assertFalse(other.get("/api/studies").json()["studies"])
        for method in (other.get, other.post, other.delete):
            self.assertEqual(method(path).status_code, 404)
        self.assertEqual(self.client.delete(path).status_code, 200)
        self.assertEqual(self.client.get(path).status_code, 404)

    def test_authenticated_encryption(self):
        encrypted = seal("first", "secret")
        self.assertNotEqual(encrypted, seal("first", "secret"))
        with self.assertRaises(InvalidTag):
            unseal("second", encrypted)
        with self.assertRaises(InvalidTag):
            unseal("first", encrypted[:-1] + bytes([encrypted[-1] ^ 1]))

    @override_settings(GEMINI_API_KEY="test")
    @patch("studies.explanations.reply")
    def test_guardrail_blocks_input_and_output(self, reply):
        path = self.save_result()
        data = {"provider": "Gemini", "question": "private input", "turn_count": 0, "guardrails": "bedrock"}
        block = {"action": "GUARDRAIL_INTERVENED", "outputs": [{"text": "private match"}]}
        self.bedrock.return_value = block
        response = self.client.post(path, data)
        self.assertContains(response, "blocked", status_code=422)
        self.assertNotIn(b"private", response.content)
        reply.assert_not_called()
        self.assertIsNone(Study.objects.get().explanation)
        request = self.bedrock.call_args.kwargs
        self.assertEqual(request["source"], "INPUT")
        self.assertEqual(request["content"], [{"text": {"text": "private input", "qualifiers": ["guard_content"]}}])
        self.assertEqual(request["guardrailVersion"], "1")
        self.bedrock.side_effect = [{"action": "NONE"}, block]
        reply.return_value = "private output"
        response = self.client.post(path, data)
        self.assertContains(response, "withheld", status_code=422)
        self.assertNotIn(b"private", response.content)
        self.assertEqual(self.bedrock.call_args.kwargs["source"], "OUTPUT")
        self.assertEqual(self.bedrock.call_args.kwargs["content"][0]["text"]["text"], "private output")
        self.assertIsNone(Study.objects.get().explanation)

    @override_settings(GEMINI_API_KEY="test")
    @patch("studies.explanations.reply")
    def test_no_bypass_on_missing_config_outage_or_unknown_action(self, reply):
        from botocore.exceptions import EndpointConnectionError
        path = self.save_result()
        data = {"provider": "Gemini", "question": "What is Grad-CAM?", "turn_count": 0}
        self.assertEqual(self.client.post(path, data).status_code, 409)
        data["guardrails"] = "bedrock"
        with override_settings(BEDROCK_GUARDRAIL_VERSION="DRAFT"):
            self.assertEqual(self.client.post(path, data).status_code, 503)
        self.bedrock.assert_not_called()
        self.bedrock.side_effect = [EndpointConnectionError(endpoint_url="test"), {}, {"action": "OTHER"}]
        for _ in range(3):
            self.assertEqual(self.client.post(path, data).status_code, 503)
        reply.assert_not_called()
        self.bedrock.side_effect = [{"action": "NONE"}, {}]
        reply.return_value = "unchecked"
        self.assertEqual(self.client.post(path, data).status_code, 503)
        self.assertIsNone(Study.objects.get().explanation)

    @override_settings(GEMINI_API_KEY="test")
    @patch("studies.explanations.reply", return_value="checked answer")
    def test_policy_change_excludes_old_chat_from_context(self, reply):
        path = self.save_result()
        data = {"provider": "Gemini", "question": "First?", "turn_count": 0, "guardrails": "bedrock"}
        self.assertEqual(self.client.post(path, data).status_code, 200)
        with override_settings(BEDROCK_GUARDRAIL_VERSION="2"):
            self.assertEqual(self.client.post(path, {**data, "question": "Next?", "turn_count": 1}).status_code, 200)
            reply.assert_called_with(SUMMARY, "Next?", [])
            self.assertEqual(len(self.client.get(path).json()["turns"]), 2)

    @override_settings(GEMINI_API_KEY="gemini-test", OPENAI_API_KEY="other-test")
    @patch("studies.explanations.httpx.post")
    def test_gemini_chat_context(self, post):
        path = self.save_result()
        self.assertEqual(self.client.get("/api/session").json()["ai"], "Gemini")
        self.assertEqual(self.client.post(path, {"provider": "OpenAI"}).status_code, 409)
        post.assert_not_called()
        post.return_value.status_code = 200
        post.return_value.json.return_value = {"candidates": [{
            "finishReason": "STOP", "content": {"parts": [
                {"thought": True, "text": "internal"}, {"text": "Gemini response"}
            ]}}]}
        data = {"provider": "Gemini", "question": "Which label was first?", "turn_count": 0, "guardrails": "bedrock"}
        result = self.client.post(path, data).json()
        self.assertEqual(result, {"question": data["question"], "answer": "Gemini response"})
        request = post.call_args.kwargs
        self.assertEqual(request["headers"]["x-goog-api-key"], "gemini-test")
        payload = request["json"]
        instructions = payload["systemInstruction"]["parts"][0]["text"]
        self.assertIn(json.dumps(SUMMARY["scores"]), instructions)
        self.assertIn(SUMMARY["focus"], instructions)
        self.assertNotIn("private image", str(payload))
        self.assertNotIn(CREDENTIALS["email"], str(payload))
        self.assertNotIn(b"Gemini response", Study.objects.get().explanation)
        self.assertNotIn(data["question"].encode(), Study.objects.get().explanation)
        self.assertEqual(self.client.get(path).json()["turns"], [result])
        self.assertEqual(self.client.post(path, data).status_code, 409)
        post.assert_called_once()
        follow = {"provider": "Gemini", "question": "And second?", "turn_count": 1, "guardrails": "bedrock"}
        self.assertEqual(self.client.post(path, follow).status_code, 200)
        self.assertEqual(post.call_args.kwargs["json"]["contents"], [
            {"role": "user", "parts": [{"text": data["question"]}]},
            {"role": "model", "parts": [{"text": result["answer"]}]},
            {"role": "user", "parts": [{"text": follow["question"]}]},
        ])
        self.assertEqual(len(self.client.get(path).json()["turns"]), 2)
        with patch("studies.inference.analyze_sample", return_value=(SUMMARY, IMAGES)):
            new_id = self.client.post("/api/analyze", {"sample": 0}).json()["id"]
        self.assertEqual(self.client.get("/api/studies/" + new_id).json()["turns"], [])
        self.assertEqual(self.client.delete(path).status_code, 200)
        self.assertEqual(self.client.get(path).status_code, 404)

    @override_settings(GEMINI_API_KEY="gemini-test")
    @patch("studies.explanations.reply")
    def test_legacy_intro_and_validation(self, reply):
        path = self.save_result()
        row = Study.objects.get()
        context = f"{row.owner_id}:{row.pk}:ai"
        row.explanation = seal(context, {"Gemini": "Previous summary"})
        row.save()
        self.assertEqual(self.client.get(path).json()["explanation"], "Previous summary")
        data = {"provider": "Gemini", "turn_count": 0, "guardrails": "bedrock"}
        for bad in ("  ", "x" * 2001):
            self.assertEqual(self.client.post(path, {**data, "question": bad}).status_code, 400)
        reply.assert_not_called()
        reply.return_value = "A follow-up answer"
        self.assertEqual(self.client.post(path, {**data, "question": "Why?"}).status_code, 200)
        reply.assert_called_once_with(SUMMARY, "Why?", [])
        self.assertEqual(self.client.get(path).json()["explanation"], "Previous summary")

    @override_settings(GEMINI_API_KEY="gemini-test", OPENAI_API_KEY="other-test")
    @patch("studies.explanations.openai")
    @patch("studies.explanations.httpx.post")
    def test_no_silent_fallback(self, post, openai):
        path = self.save_result()
        post.return_value.status_code = 429
        response = self.client.post(path, {"provider": "Gemini", "question": "Why?", "turn_count": 0, "guardrails": "bedrock"})
        self.assertContains(response, "quota", status_code=502)
        openai.assert_not_called()
        self.assertIsNone(Study.objects.get().explanation)

    @override_settings(OPENAI_API_KEY="test-key")
    @patch("openai.OpenAI")
    def test_opt_in_ai(self, sdk):
        path = self.save_result()
        sdk.assert_not_called()
        create = sdk.return_value.__enter__.return_value.responses.create
        create.return_value.output_text = "Generated explanation"
        create.return_value.status = "completed"
        data = {"provider": "OpenAI", "question": "Explain this result", "turn_count": 0, "guardrails": "bedrock"}
        self.assertEqual(self.client.post(path, data).json()["answer"], "Generated explanation")
        kwargs = create.call_args.kwargs
        self.assertFalse(kwargs["store"])
        self.assertEqual(kwargs["input"], [{"role": "user", "content": data["question"]}])
        self.assertNotIn(b"Generated explanation", Study.objects.get().explanation)
        self.assertEqual(self.client.get(path).json()["turns"][0]["answer"], "Generated explanation")
        create.assert_called_once()


@skipUnless(settings.MODEL_PATH.is_file(), "Requires the local ViT-Small checkpoint")
class ModelIntegrationTests(TestCase):
    def test_real_image_round_trip(self):
        cache.clear()
        self.client.post("/api/auth/register", CREDENTIALS)
        with sample_path(0).open("rb") as image:
            response = self.client.post("/api/analyze", {"image": image})
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(len(result["scores"]), 6)
        self.assertAlmostEqual(sum(score for _, score in result["scores"]), 1, places=5)
        self.assertEqual(result["scores"][0][0], "Polyps")
        self.assertNotEqual(result["original"], result["overlay"])
        self.assertEqual(self.client.get("/api/studies/" + result["id"]).json()["overlay"], result["overlay"])

    def test_heatmap_targets_and_repeatability(self):
        import torch
        from . import inference

        image = inference.read_image(sample_path(0))
        tensor = inference.preprocess(image)
        pair = torch.cat([tensor, tensor.flip(-1)])
        net = inference.model()
        with torch.no_grad():
            before = net(tensor)[0]
        top, other = before.topk(2).indices.tolist()
        first = inference.gradcam(net, pair, top)
        second = inference.gradcam(net, pair, other)
        repeated = inference.gradcam(net, pair, top)
        self.assertEqual(first.shape, (2, 14, 14))
        torch.testing.assert_close(first, repeated)
        self.assertFalse(torch.allclose(first[0], second[0]))
        self.assertGreater(inference.agreement(*first), 0.5)
        with torch.no_grad():
            torch.testing.assert_close(before, net(tensor)[0])
        self.assertTrue(all(p.grad is None for p in net.parameters()))


class HeatmapTests(TestCase):
    @patch("studies.inference.gradcam")
    @patch("studies.inference.model")
    def test_unstable_and_flat_signals(self, model, gradcam):
        import torch
        from . import inference

        model.return_value.return_value = torch.tensor([[1., 0., 0., 0., 0., 0.]])
        image = Image.new("RGB", (100, 80))
        grids = torch.zeros(2, 14, 14)
        gradcam.return_value = grids
        summary, images = inference.analyze(image)
        self.assertIsNone(images["overlay"])
        self.assertEqual(summary["focus"], "No distinct peak")
        grids[:, 1, 1] = 1
        summary, images = inference.analyze(image)
        self.assertEqual(summary["focus"], "Unstable under horizontal mirroring")
        self.assertIsNotNone(images["overlay"])
        grids[1] = grids[0].flip(-1)
        summary, images = inference.analyze(image)
        self.assertEqual(summary["mirror_correlation"], 1)
        self.assertEqual(summary["focus"], "Upper left")


class RecoveryTests(TestCase):
    def setUp(self):
        cache.clear()
        self.code = self.client.post("/api/auth/register", CREDENTIALS).json()["recovery_code"]
        self.other = Client()
        self.payload = dict(email=CREDENTIALS["email"], code=self.code.lower(),
                            password="Durable-fern-3941!", confirm="Durable-fern-3941!")

    def test_recovery_requires_reauthentication(self):
        url = "/api/auth/recovery"
        self.assertEqual(self.other.post(url, CREDENTIALS).status_code, 401)
        self.assertEqual(self.client.post(url, {"password": "wrong"}).status_code, 400)
        self.assertEqual(self.client.post(url, CREDENTIALS).json()["recovery_code"], self.code)
        self.assertNotIn("recovery_code", self.client.get("/api/session").json())

    def test_invalid_reset(self):
        url = "/api/auth/reset"
        for changes in ({"code": "X"*32}, {"email": "other@example.org"},
                        {"confirm": "mismatch"}, {"password": "123", "confirm": "123"}):
            self.assertEqual(self.other.post(url, self.payload | changes).status_code, 400)
        self.assertTrue(User.objects.get().check_password(CREDENTIALS["password"]))

    def test_reset_rotates_code_and_invalidates_sessions(self):
        url = "/api/auth/reset"
        response = self.other.post(url, self.payload)
        self.assertNotEqual(response.json()["recovery_code"], self.code)
        self.assertEqual(self.other.post(url, self.payload).status_code, 400)
        self.assertIsNone(self.client.get("/api/session").json()["email"])
        self.assertEqual(self.client.post("/api/auth/login", CREDENTIALS).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", self.payload).status_code, 200)
        self.assertEqual(User.objects.get().email, "")
