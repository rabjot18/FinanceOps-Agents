#!/usr/bin/env python3
"""Real-time screenshots: click forward through a slide like a presenter, and screenshot as it plays.

shoot.py jumps straight to a step (snap rendering), and headless virtual time does not run
CSS transitions reliably. Bugs that only show up when you click forward (an element that should
fade out but doesn't, a half-finished animation) need this tool.

    uv run --no-project --with websocket-client python3 tools/rt.py URL OUTPREFIX t1 t2 ... \
        [--next-at=ms,ms,...] [--js=ms|code ...] [--scale=0.5]

  URL           e.g. "file:///abs/path/deck.html#5.0" (slide 5, step 0)
  OUTPREFIX     PNGs are written as OUTPREFIX-<t>.png
  t1 t2 ...     milliseconds after load at which to take a screenshot
  --next-at     call Deck.next() at these times (one click each)
  --js=ms|code  run any JS at that time (repeatable), e.g. --js="2000|Deck.prev()"

Console errors and uncaught exceptions are printed, so this doubles as a JS error check.
"""
import base64
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from websocket import create_connection

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main() -> None:
    pos = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(pos) < 3:
        print(__doc__)
        sys.exit(1)
    url, prefix, times = pos[0], pos[1], [int(t) for t in pos[2:]]
    nexts, jss, scale = [], [], 0.5
    for a in sys.argv[1:]:
        if a.startswith("--next-at="):
            nexts = [int(x) for x in a.split("=", 1)[1].split(",") if x]
        elif a.startswith("--js="):
            ms, code = a[5:].split("|", 1)
            jss.append((int(ms), code))
        elif a.startswith("--scale="):
            scale = float(a.split("=", 1)[1])

    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    profile = tempfile.mkdtemp()
    chrome = subprocess.Popen(
        [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--remote-debugging-port={port}",
         f"--user-data-dir={profile}", "--window-size=1920,1080", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        tabs = None
        for _ in range(60):
            try:
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json").read()); break
            except Exception:
                time.sleep(0.2)
        ws = create_connection([t for t in tabs if t["type"] == "page"][0]["webSocketDebuggerUrl"])
        mid = [0]

        def send(method, params=None):
            mid[0] += 1
            ws.send(json.dumps({"id": mid[0], "method": method, "params": params or {}}))
            while True:
                r = json.loads(ws.recv())
                m = r.get("method")
                if m == "Runtime.consoleAPICalled" and r["params"]["type"] in ("error", "warning"):
                    args = [x.get("value", x.get("description")) for x in r["params"]["args"]]
                    print("CONSOLE", r["params"]["type"], args)
                if m == "Runtime.exceptionThrown":
                    print("EXCEPTION", r["params"]["exceptionDetails"].get("exception", {}).get("description"))
                if r.get("id") == mid[0]:
                    return r

        send("Runtime.enable"); send("Page.enable")
        send("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": scale, "mobile": False})
        send("Page.navigate", {"url": url})
        t0 = time.time()
        events = [(t, "shot", None) for t in times] + [(t, "js", "Deck.next()") for t in nexts] + [(t, "js", c) for t, c in jss]
        events.sort(key=lambda e: (e[0], e[1] != "js"))
        for t, kind, arg in events:
            delay = t / 1000 - (time.time() - t0)
            if delay > 0:
                time.sleep(delay)
            if kind == "js":
                send("Runtime.evaluate", {"expression": arg})
            else:
                r = send("Page.captureScreenshot", {"format": "png"})
                out = f"{prefix}-{t}.png"
                os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
                with open(out, "wb") as f:
                    f.write(base64.b64decode(r["result"]["data"]))
                print(out)
        ws.close()
    finally:
        chrome.terminate()
        try:
            chrome.wait(5)
        except Exception:
            chrome.kill()


if __name__ == "__main__":
    main()
