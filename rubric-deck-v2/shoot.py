#!/usr/bin/env python3
"""Screenshot deck states with headless Chrome, to check slides without clicking through.

    python3 shoot.py 1.0 2.3 5            # slide.step pairs (1-based slide)
    python3 shoot.py --html /tmp/x.html 1.0 1.2 --dir /tmp/shots
    uv run --no-project --with pillow python3 shoot.py 1.0 1.1 1.2 --sheet
        (--sheet also writes sheet.png: all shots in one 3-column contact sheet)

Writes PNGs named s<slide>-<step>.png into --dir (default /tmp/deck-shots) and
prints their paths. Animations get --wait ms of virtual time to finish.
"""

import argparse
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("states", nargs="+", help="slide.step, e.g. 3.2 (1-based slide)")
    ap.add_argument("--html", default=str(ROOT / "deck.html"))
    ap.add_argument("--dir", default="/tmp/deck-shots")
    ap.add_argument("--wait", type=int, default=4000, help="virtual ms to let animations run")
    ap.add_argument("--scale", type=float, default=0.5, help="output scale (0.5 -> 960x540)")
    ap.add_argument("--query", default="", help="extra URL query, e.g. warp=3000 (slides that support it fast-forward their animation)")
    ap.add_argument("--sheet", action="store_true", help="also write a contact sheet (needs pillow)")
    args = ap.parse_args()
    out_dir = Path(args.dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    w, h = int(1920 * args.scale), int(1080 * args.scale)
    pngs = []
    for s in args.states:
        slide, _, step = s.partition(".")
        step = step or "0"
        png = out_dir / f"s{slide}-{step}.png"
        q = f"?{args.query}" if args.query else ""
        url = f"file://{Path(args.html).resolve()}{q}#{slide}.{step}"
        subprocess.run(
            [
                CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                f"--window-size={w},{h}", f"--virtual-time-budget={args.wait}",
                f"--screenshot={png}", url,
            ],
            check=True, capture_output=True,
        )
        print(png)
        pngs.append(png)
    if args.sheet:
        from PIL import Image, ImageDraw

        ims = [Image.open(p) for p in pngs]
        cols = min(3, len(ims))
        rows = (len(ims) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * w + (cols - 1) * 8, rows * h + (rows - 1) * 8), "white")
        for k, (im, name) in enumerate(zip(ims, args.states)):
            x, y = (k % cols) * (w + 8), (k // cols) * (h + 8)
            sheet.paste(im, (x, y))
            ImageDraw.Draw(sheet).text((x + 8, y + 6), name, fill="yellow")
        out = out_dir / "sheet.png"
        sheet.save(out)
        print(out)


if __name__ == "__main__":
    main()
