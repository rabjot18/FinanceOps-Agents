# Deck

Animated HTML deck built with the `ai-first-slides` Claude Code skill. The story and slide list are in `outline.md`.

## Present
1. `python3 build.py` builds everything into **`deck.html`**, a single self-contained file (works offline, no server).
2. Open it in Chrome and press **F** for fullscreen. Press **P** for the presenter window (notes, timer, pace).

| Key | Does |
|---|---|
| → / Space / click | next build step (then next slide) |
| ← | previous step |
| ↓ / ↑ | next / previous slide, skipping steps |
| `12` Enter | jump to slide 12 |
| R | replay the current slide |
| N | speaker notes overlay |
| P | presenter window (notes, timer, ahead/behind, next slide) |
| S | short mode: skip slides marked `data-optional` |
| B | blackout |
| ? | help |

URL hash `#12.3` opens slide 12 at step 3.

## Edit
```
deck.config.json  title, footer, section label and sections (drives dividers, footer and the agenda map)
deck.css          design system (palette, type, chips, cards, step reveals)
deck.js           engine (steps, hooks, animation helpers, presenter, pacing)
slides/           one HTML fragment per slide; prefix = section*100 + position (steps of 10)
assets/           logos and images (inlined at build)
build.py          stitches slides into deck.html  (--only 200-260 --out /tmp/x.html for a subset)
shoot.py          headless screenshots of slide.step states (jumped to), with --sheet for a contact sheet
tools/rt.py       real-time click-through screenshots, prints console errors
```
Start new slides from `slides/110-example-build.html`. Conventions, patterns and checklists live in the skill's `references/` folder.

## Check slides without clicking
```
python3 build.py --only 100-190 --out /tmp/check.html
uv run --no-project --with pillow python3 shoot.py --html /tmp/check.html 2.0 2.1 2.2 --sheet
uv run --no-project --with websocket-client python3 tools/rt.py "file:///tmp/check.html#2.0" /tmp/rt/s2 3000 9000 --next-at=1500,3000
```
