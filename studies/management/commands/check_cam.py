"""Compare attribution methods on test images, without reading any user studies."""
import csv
from collections import defaultdict
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from studies import inference


def test_paths(offset, limit):
    by_class = defaultdict(list)
    with (settings.BASE_DIR / "notebooks/data/test.csv").open() as file:
        for row in csv.DictReader(file):
            label = row["class_name"]
            relative = label + "/" + Path(row["image_path"]).name
            if relative not in inference.SAMPLES:
                by_class[label].append(settings.BASE_DIR / "dataset" / relative)
    if len(by_class) != 6 or any(len(v) < offset + limit for v in by_class.values()):
        raise CommandError("Not enough test images for that range.")
    return [path for group in by_class.values() for path in group[offset:offset + limit]]


def old_maps(net, pair, target):
    import numpy as np
    import torch
    from pytorch_grad_cam import GradCAMPlusPlus
    from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget

    def reshape(tokens):
        return tokens[:, 1:, :].reshape(len(tokens), 14, 14, -1).permute(0, 3, 1, 2)

    with GradCAMPlusPlus(net, [net.blocks[-1].norm1], reshape_transform=reshape) as cam:
        result = cam(input_tensor=pair, targets=[ClassifierOutputTarget(target)] * 2)
    net.zero_grad(set_to_none=True)
    lo, hi = np.percentile(result, [1, 99.5], axis=(1, 2), keepdims=True)
    heat = np.clip((result - lo) / (hi - lo + 1e-8), 0, 1)
    return torch.nn.functional.avg_pool2d(torch.tensor(heat).float(), 16)


class Command(BaseCommand):
    help = "Compare legacy Grad-CAM++ and multi-layer Grad-CAM stability and deletion scores."

    def add_arguments(self, parser):
        parser.add_argument("--per-class", type=int, default=10)
        parser.add_argument("--offset", type=int, default=10)

    def handle(self, *args, **options):
        import torch

        if options["per_class"] < 1 or options["offset"] < 0:
            raise CommandError("Use a positive count and non-negative offset.")
        paths = test_paths(options["offset"], options["per_class"])
        net = inference.model()
        results = []
        rng = torch.Generator().manual_seed(42)
        for path in paths:
            x = inference.preprocess(inference.read_image(path))
            with torch.no_grad():
                scores = net(x)[0]
                target = int(scores.argmax())
            pair = torch.cat([x, x.flip(-1)])
            legacy = old_maps(net, pair, target)
            current = inference.gradcam(net, pair, target)
            checks = [inference.agreement(*grids) for grids in [legacy, current]]
            # Replace the top 39/196 patches with the normalized training mean.
            # Compare to three equally sized random masks on the same input.
            maps = torch.cat([legacy[:1], current[:1], torch.rand(3, 14, 14, generator=rng)])
            masks = torch.ones(len(maps), 196)
            masks.scatter_(1, maps.flatten(1).topk(39).indices, 0)
            masks = masks.view(-1, 1, 14, 14).repeat_interleave(16, 2).repeat_interleave(16, 3)
            with torch.no_grad():
                drops = scores[target] - net(x * masks)[:, target]
            results.append([*checks, drops[0], drops[1], drops[2:].mean()])
        averages = torch.tensor(results).mean(dim=0)
        self.stdout.write(f"{len(paths)} non-demo images. Mean mirror correlation, mean logit drop:")
        for i, label in enumerate(["Grad-CAM++", inference.CAM_METHOD]):
            self.stdout.write(f"{label}: {averages[i]:.3f}, {averages[i+2]:.3f}")
        self.stdout.write(f"Random deletion mean logit drop: {averages[4]:.3f}")
