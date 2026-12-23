"""Draws the installer's pictures (art/*.bmp) from art.html, one per screen scale.

Only needed after changing art.html; the pictures are committed.
Needs Windows with Edge, Pillow and the Noto Serif JP font: python make-art.py
"""
import pathlib, subprocess, tempfile
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
SCALES = (100, 125, 150, 175, 200)  # keep in step with window.nsh
SIZES = {"home": (535, 385), "wait": (535, 385)}
SIZES |= {f"go-{k}": (254, 46) for k in ("install", "update", "again", "older")}
SIZES |= {f"word-{i}": (420, 176) for i in range(6)}


def draw(name, size, scale, out, tmp):
    shot = pathlib.Path(tmp) / "shot.png"
    shot.unlink(missing_ok=True)
    subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--disable-lcd-text",
                    "--allow-file-access-from-files", f"--user-data-dir={tmp}", "--window-size=700,600",
                    f"--force-device-scale-factor={scale / 100}", f"--screenshot={shot}",
                    f"{(HERE / 'art.html').as_uri()}?p={name}"], check=True, capture_output=True)
    box = (0, 0, size[0] * scale // 100, size[1] * scale // 100)
    picture = Image.open(shot).convert("RGB").crop(box)
    picture.quantize(256, dither=Image.Dither.NONE).save(out)  # 256 colours: a third of the size


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    for name, size in SIZES.items():
        for scale in SCALES:
            draw(name, size, scale, HERE / "art" / f"{name}-{scale}.bmp", tmp)
    draw("header", (300, 114), 100, HERE / "art" / "header.bmp", tmp)
