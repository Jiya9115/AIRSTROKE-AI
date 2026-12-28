"""Train the sketch classifier on Google's Quick Draw bitmaps (CC BY 4.0) and export ONNX.

Only needed to retrain: pip install torch onnx, then python scripts/train_sketch.py
"""
import json
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import torch
from torch import nn

CLASSES = [
    "apple", "airplane", "bicycle", "bird", "book", "car", "cat", "chair", "clock", "cloud",
    "coffee cup", "crown", "envelope", "eye", "face", "fish", "flower", "guitar", "hat", "house",
    "key", "ladder", "leaf", "light bulb", "lightning", "moon", "mountain", "pizza", "scissors",
    "star", "sun", "tree", "umbrella",
]
PER_CLASS, TEST_PER_CLASS, EPOCHS = 5000, 500, 6
MODELS = Path(__file__).resolve().parents[1] / "models"
BASE = "https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/"


def fetch(name: str) -> np.ndarray:
    """Download only the first rows of a class file using an HTTP range request."""
    need = 256 + (PER_CLASS + TEST_PER_CLASS) * 784
    request = urllib.request.Request(BASE + urllib.parse.quote(name) + ".npy", headers={"Range": f"bytes=0-{need}"})
    with urllib.request.urlopen(request, timeout=60) as response:
        raw = response.read()
    offset = 10 + int.from_bytes(raw[8:10], "little")
    rows = np.frombuffer(raw, np.uint8, (PER_CLASS + TEST_PER_CLASS) * 784, offset)
    return rows.reshape(-1, 1, 28, 28).copy()


def network(n: int) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(1, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(32, 64, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(64, 96, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Flatten(), nn.Dropout(0.3), nn.Linear(96 * 9, 256), nn.ReLU(), nn.Linear(256, n),
    )


def main() -> None:
    torch.manual_seed(1)
    data = [fetch(name) for name in CLASSES]
    x = torch.from_numpy(np.concatenate([d[:PER_CLASS] for d in data]))
    y = torch.arange(len(CLASSES)).repeat_interleave(PER_CLASS)
    tx = torch.from_numpy(np.concatenate([d[PER_CLASS:] for d in data])).float() / 255
    ty = torch.arange(len(CLASSES)).repeat_interleave(TEST_PER_CLASS)
    net = network(len(CLASSES))
    optimiser = torch.optim.AdamW(net.parameters(), lr=2e-3)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 3e-3, total_steps=EPOCHS * (len(x) // 128))
    accuracy = 0.0
    for epoch in range(EPOCHS):
        net.train()
        order = torch.randperm(len(x))
        for i in range(len(x) // 128):
            batch = order[i * 128:(i + 1) * 128]
            loss = nn.functional.cross_entropy(net(x[batch].float() / 255), y[batch])
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            schedule.step()
        net.eval()
        with torch.no_grad():
            accuracy = (torch.cat([net(c).argmax(1) for c in tx.split(512)]) == ty).float().mean().item()
        print(f"epoch {epoch + 1}: test accuracy {accuracy:.3f}", flush=True)
    MODELS.mkdir(exist_ok=True)
    torch.onnx.export(net, torch.zeros(1, 1, 28, 28), str(MODELS / "sketch.onnx"), dynamo=False, opset_version=13)
    (MODELS / "sketch_labels.json").write_text(json.dumps(CLASSES))
    (MODELS / "sketch_metrics.json").write_text(json.dumps(
        {"test_accuracy": round(accuracy, 4), "classes": len(CLASSES), "test_per_class": TEST_PER_CLASS}))


if __name__ == "__main__":
    main()
