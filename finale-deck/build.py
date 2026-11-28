#!/usr/bin/env python3
"""Build the deck into one self-contained HTML file.

    python3 build.py                      # -> deck.html (all slides)
    python3 build.py --only 110,200-260    # preview a subset (by file prefix)
    python3 build.py --only 220 --out /tmp/x.html

Each file in slides/ is an HTML fragment holding one or more
<section class="slide" data-id="..."> elements, plus optional <style> and
<script> (scripts call Deck.register). Files are numbered section*100 + position
(gaps of 10 leave room to insert), and the section number comes from the prefix:
220-attention.html -> section 2. Images under assets/ are inlined.
"""

import argparse
import base64
import html
import json
import mimetypes
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def data_uri(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def inline_assets(html: str) -> str:
    def sub(m: re.Match) -> str:
        p = ROOT / m.group(2)
        return m.group(1) + (data_uri(p) if p.exists() else m.group(2)) + m.group(3)

    return re.sub(r'(["(])(assets/[^")]+)([")])', sub, html)


def deck_config() -> dict:
    """Deck settings from deck.config.json (title, footer, sectionLabel, sections)."""
    p = ROOT / "deck.config.json"
    return json.loads(p.read_text()) if p.exists() else {}


def parse_only(spec: str | None) -> set[int] | None:
    if not spec:
        return None
    keep: set[int] = set()
    for part in spec.split(","):
        if "-" in part:
            a, b = part.split("-")
            keep.update(range(int(a), int(b) + 1))
        else:
            keep.add(int(part))
    return keep


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma list / ranges of slide prefixes, e.g. 110,200-260")
    ap.add_argument("--out", default=str(ROOT / "deck.html"))
    args = ap.parse_args()
    keep = parse_only(args.only)
    cfg = deck_config()

    parts = []
    for f in sorted((ROOT / "slides").glob("*.html")):
        m = re.match(r"(\d+)", f.name)
        if not m:
            continue
        prefix = int(m.group(1))
        if keep is not None and prefix not in keep:
            continue
        act = prefix // 100
        frag = f.read_text()
        frag = re.sub(
            r"<section(?![^>]*data-act=)",
            f'<section data-act="{act}" data-src="{f.name}"',
            frag,
        )
        parts.append(f"<!-- ===== {f.name} ===== -->\n{frag.strip()}\n")

    shell = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(cfg.get("title", "Deck"))}</title>
<style>
{(ROOT / "deck.css").read_text()}
</style>
<script>
window.DECK_CONFIG = {json.dumps(cfg)};
</script>
<script>
{(ROOT / "deck.js").read_text()}
</script>
</head>
<body data-logo="assets/mark.svg">
<div id="viewport"><div id="stage">
{"".join(parts)}
</div></div>
</body>
</html>
"""
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(inline_assets(shell))
    print(f"built {out} ({len(parts)} slide files, {out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
