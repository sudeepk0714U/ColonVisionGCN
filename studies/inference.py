"""Single-image ViT-Small pipeline matching notebooks/colon_disease_pipeline.ipynb."""
import base64
from functools import lru_cache
from io import BytesIO
from threading import Lock

from django.conf import settings
from PIL import Image, ImageOps

LABELS = ("Dyed lifted polyps", "Dyed resection margins", "Normal cecum",
          "Normal Z-line", "Polyps", "Ulcerative colitis")
SAMPLES = (
    "polyps/0b4a70c1-aa5e-467c-9b60-dda2c4cb1315.jpg",
    "normal-cecum/d8ef4f0f-f1a3-41a5-a605-91f0261b6fe9.jpg",
    "ulcerative-colitis/0f97b3c0-1770-4a28-8502-c283a7a9e176.jpg",
    "dyed-lifted-polyps/0a7ece5b-caaa-496e-9e6e-0c7eab171527.jpg",
    "normal-z-line/1e6fbd4d-d997-42e7-b8c1-58c96f633e3e.jpg",
    "dyed-resection-margins/f9a003d6-f059-4462-a848-c1bb11a7f0ad.jpg",
)
# CAM installs temporary hooks on the shared model.
model_lock = Lock()


def read_image(source):
    with Image.open(source, formats=["JPEG", "PNG"]) as im:
        if im.width * im.height > 16_000_000 or min(im.size) < 32 or getattr(im, "is_animated", False):
            raise ValueError("Unsupported dimensions")
        image = ImageOps.exif_transpose(im).convert("RGB")
        image.info.clear()
        return image


def jpeg(image):
    buf = BytesIO()
    image.save(buf, "JPEG", quality=91)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


@lru_cache(maxsize=1)
def model():
    import timm
    import torch

    torch.set_num_threads(min(4, torch.get_num_threads()))
    net = timm.create_model("vit_small_patch16_224", pretrained=False, num_classes=len(LABELS))
    weights = torch.load(settings.MODEL_PATH, map_location="cpu", weights_only=True)
    net.load_state_dict(weights.get("state_dict", weights))
    return net.eval()


def preprocess(image):
    import cv2
    import numpy as np
    from torchvision.transforms.functional import normalize, to_tensor

    rgb = np.asarray(image.resize((224, 224), Image.Resampling.BILINEAR))
    sharp = cv2.addWeighted(rgb, 1.5, cv2.GaussianBlur(rgb, (0, 0), 1.0), -0.5, 0)
    lap = np.abs(cv2.Laplacian(cv2.cvtColor(sharp, cv2.COLOR_RGB2GRAY), cv2.CV_32F))
    edges = cv2.normalize(lap, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    enhanced = cv2.addWeighted(sharp, 0.85, cv2.cvtColor(edges, cv2.COLOR_GRAY2RGB), 0.15, 0)
    return normalize(to_tensor(enhanced), [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]).unsqueeze(0)


CAM_METHOD = "Multi-layer Grad-CAM"


def gradcam(net, tensor, target):
    """Return 14×14 positive evidence for a fixed class, one grid per input."""
    from contextlib import ExitStack
    import torch

    features = []
    with ExitStack() as hooks:
        for block in net.blocks[-4:]:
            handle = block.norm1.register_forward_hook(
                lambda module, inputs, output: features.append(output)
            )
            hooks.callback(handle.remove)
        logits = net(tensor)
        gradients = torch.autograd.grad(logits[:, target].sum(), features)

    # Remove the CLS token *after* differentiation. Average gradients over
    # patches separately for each channel, layer and image (standard Grad-CAM).
    maps = []
    for activations, grads in zip(features, gradients):
        weights = grads[:, 1:].mean(dim=1, keepdim=True)
        grid = (activations.detach()[:, 1:] * weights).sum(dim=-1).relu()
        # Give each block equal weight. Preserve zero maps and avoid percentile
        # clipping, which used to turn several unrelated peaks bright red.
        maps.append(grid / grid.amax(dim=1, keepdim=True).clamp_min(1e-12))
    return torch.stack(maps).mean(0).reshape(len(tensor), *net.patch_embed.grid_size)


def agreement(original, mirrored):
    """Pearson correlation after undoing the mirror transform."""
    import torch
    a = original.flatten() - original.mean()
    b = mirrored.flip(-1).flatten() - mirrored.mean()
    return torch.nn.functional.cosine_similarity(a, b, dim=0).item()


def analyze(image):
    import cv2
    import numpy as np
    import torch

    with model_lock:
        net = model()
        tensor = preprocess(image)
        with torch.no_grad():
            probs = net(tensor).softmax(dim=1)[0].tolist()
        top = probs.index(max(probs))
        # The mirror is a sensitivity check only. It never changes the prediction
        # or contributes to the displayed heatmap.
        original, mirrored = gradcam(net, torch.cat([tensor, tensor.flip(-1)]), top)

    correlation = agreement(original, mirrored)
    heat = original.numpy()
    has_signal = bool(np.isfinite(heat).all() and np.ptp(heat) > 1e-6)
    focus = "No distinct peak"
    if has_signal and correlation >= 0.5:
        y, x = np.unravel_index(heat.argmax(), heat.shape)
        row = int((y + 0.5) * 3 / heat.shape[0])
        col = int((x + 0.5) * 3 / heat.shape[1])
        focus = ("Upper", "Middle", "Lower")[row] + " " + ("left", "center", "right")[col]
    elif has_signal:
        focus = "Unstable under horizontal mirroring"

    image.thumbnail((1440, 1440))
    images = {"original": jpeg(image), "overlay": None}
    if has_signal:
        # Interpolate only for display. Keep the original visible in low-response areas.
        heat = cv2.resize(heat / heat.max(), image.size, interpolation=cv2.INTER_LINEAR)
        color = cv2.applyColorMap(np.uint8(heat * 255), cv2.COLORMAP_TURBO)
        alpha = (0.68 * heat)[..., None]
        rgb = np.asarray(image)
        overlay = (1 - alpha) * rgb + alpha * cv2.cvtColor(color, cv2.COLOR_BGR2RGB)
        images["overlay"] = jpeg(Image.fromarray(np.uint8(overlay)))

    summary = {
        "scores": sorted(zip(LABELS, probs), key=lambda item: -item[1]),
        "focus": focus,
        "method": CAM_METHOD,
        "mirror_correlation": round(correlation, 4) if has_signal else None,
    }
    return summary, images


def sample_path(index):
    return settings.BASE_DIR / "dataset" / SAMPLES[index]


@lru_cache(maxsize=len(SAMPLES))
def analyze_sample(index):
    return analyze(read_image(sample_path(index)))
