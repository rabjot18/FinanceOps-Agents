"use client";
// The 40-second problem story + the summary slide, for the hackathon's "Problem & user insight" minute.
// Presenter keys: Space start/pause · R restart · → summary slide · ← back to the story · M mute · F fullscreen.
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { Sfx } from "./sfx";
import World, { type Clock } from "./World";

const STORY = 40;
const END = 60; // the slide keeps its own little timeline for its entrance
const WIPES = [7, 12, 15, 19, 25, 31, 36, 40];

type Bubble = { from: number; to: number; x: number; y: number; kind: "speech" | "thought" | "voice"; text: string; tail?: "down" | "left" | "right" };
const BUBBLES: Bubble[] = [
  { from: 0.7, to: 4.05, x: 50, y: 13, kind: "speech", text: "Hi! I'm Sam. I own Maple Comfort Heating & Plumbing!" },
  { from: 4.3, to: 7.0, x: 50, y: 13, kind: "speech", text: "And this is my team: Marco and Leah!" },
  { from: 8.2, to: 12, x: 34, y: 12, kind: "thought", text: "OMG I can't answer right now… I'm literally holding back a flood!" },
  { from: 12.5, to: 15, x: 50, y: 19, kind: "speech", text: "No answer… I'll try someone else." },
  { from: 15.8, to: 19, x: 62, y: 14, kind: "thought", text: "Who keeps calling?!" },
  { from: 20.1, to: 25, x: 42, y: 11, kind: "speech", text: "Did I invoice the furnace job on Tuesday? Did they even pay?" },
  { from: 28.45, to: 30.05, x: 30, y: 11, kind: "speech", text: "Hi, just following up on that invoice… again." },
  { from: 29.3, to: 31, x: 33, y: 33, kind: "voice", text: "I already paid?!" },
  { from: 30.1, to: 31, x: 22, y: 12, kind: "thought", text: "…did they?" },
  { from: 32.8, to: 36, x: 33, y: 11, kind: "thought", text: "I've done the work… where's the money?" },
  { from: 37.1, to: 40, x: 50, y: 4, kind: "speech", text: "I'm great at fixing pipes. Not at being a receptionist AND an accountant." },
];

// Sound cues on the story clock.
type Cue = [number, (s: Sfx) => void];
const ring = (s: Sfx) => s.ringOnce();
const CUES: Cue[] = [
  [0.15, (s) => { s.pop(); s.startMusic("happy"); }],
  [4.2, (s) => s.pop()], [4.5, (s) => s.pop()],
  [7.3, (s) => s.startSpray()], [7.6, ring], [9.0, ring], [10.4, ring],
  [12.05, (s) => s.ding()], [12.5, (s) => s.sadTrombone()], [13.2, (s) => s.vanZoom()],
  [13.45, (s) => s.coin()], [13.8, (s) => s.coin()], [14.15, (s) => s.coin()],
  [15.0, (s) => s.stop("spray")],
  ...[15.5, 16.4, 17.1, 17.6, 18.0, 18.3].map((t): Cue => [t, (s) => s.buzz()]),
  [19.0, (s) => s.stopMusic()],
  ...Array.from({ length: 12 }, (_, i): Cue => [19.2 + i * 0.5, (s) => s.tick()]),
  [21.4, (s) => s.rustle()], [23.4, (s) => s.slideWhistle()],
  [25.6, (s) => s.flip()], [26.6, (s) => s.flip()], [27.6, (s) => s.flip()], [28.2, (s) => s.stamp()],
  [28.6, (s) => s.startMusic("hold")], [31.0, (s) => { s.stopMusic(); s.startDrone(); }],
  [36.0, (s) => s.stop("drone")], [36.3, (s) => { s.thud(); s.rustle(); }], [38.35, (s) => s.scratch()],
  ...WIPES.map((b): Cue => [b - 0.25, (s) => s.whoosh()]),
  ...[40.5, 41.0, 41.6, 42.2, 42.9].map((t): Cue => [t, (s) => s.pop()]),
];

const between = (t: number, a: number, b: number) => t >= a && t < b;

function BubbleView({ b, t }: { b: Bubble; t: number }) {
  return (
    <div key={b.text} className={`st-bubble st-${b.kind}`} style={{ left: `${b.x}%`, top: `${b.y}%`, opacity: t > b.to - 0.15 ? 0 : 1 }}>
      {b.kind === "voice" && <span className="st-voice-icon" aria-hidden="true">📞</span>}
      {b.text}
      {b.kind === "thought" && <><i className="st-dot st-d1" /><i className="st-dot st-d2" /></>}
    </div>
  );
}

function Overlays({ t }: { t: number }) {
  const missed = t >= 17.6 ? 9 : t >= 16.6 ? 5 : 3;
  const day = t >= 27.6 ? 45 : t >= 26.6 ? 30 : 14;
  return (
    <>
      {BUBBLES.filter((b) => between(t, b.from, b.to)).map((b) => <BubbleView key={b.text} b={b} t={t} />)}

      {between(t, 12.05, 15) && (
        <div className="st-toast"><span className="st-toast-ico">📵</span><div><b>Missed call</b><span>(416) 555-0150 · just now</span></div></div>
      )}
      {between(t, 15.4, 19) && <div key={missed} className="st-badge">{missed} missed calls</div>}
      {between(t, 19.2, 25) && <div className="st-clocktag">11:47 pm</div>}

      {between(t, 25.3, 31) && (
        <div className="st-side">
          <div key={day} className="st-cal"><span>Invoice sent</span><b>Day {day}</b><em>still unpaid</em></div>
          {t >= 27.9 && (
            <div className="st-env">
              <p>Invoice #1042</p><b>$149.00</b><p>Alex Morgan · furnace repair</p>
              {t >= 28.2 && <span className="st-stamp">OVERDUE</span>}
            </div>
          )}
        </div>
      )}
      {between(t, 31.4, 36) && (
        <div className="st-side">
          <div className="st-bank">
            <p className="st-bank-k">Business account</p>
            <b>$312.40</b>
            <span className="st-low">Low balance</span>
            <div className="st-pay"><span>Payroll · Friday</span><b>$4,860.00</b></div>
          </div>
        </div>
      )}
      {between(t, 38.4, 40) && <div className="st-caption">Every missed call is lost work.<br />Every late invoice is lost cash.</div>}
      {WIPES.filter((b) => Math.abs(t - b) < 0.36).map((b) => <div key={b} className="st-wipe"><i /></div>)}
    </>
  );
}

function Count({ to, start, suffix = "", decimals = 0 }: { to: number; start: number; suffix?: string; decimals?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; const t0 = performance.now() + start * 1000;
    const step = (now: number) => { const k = Math.max(0, Math.min(1, (now - t0) / 900)); setV(to * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, start]);
  return <>{v.toFixed(decimals)}{suffix}</>;
}

function Slide() {
  return (
    <div className="st-slide">
      <p className="st-kick st-in" style={{ animationDelay: "0.2s" }}>The problem · user insight</p>
      <h1 className="st-in" style={{ animationDelay: "0.45s" }}>Small service businesses lose money at both ends of every job</h1>
      <p className="st-who st-in" style={{ animationDelay: "0.8s" }}><b>Who:</b> owner-operators of small service businesses (trades, salons, clinics) with 2–10 people. The owner does the work <i>and</i> all the admin.</p>
      <div className="st-leaks">
        <div className="st-leak st-in" style={{ animationDelay: "1.0s" }}>
          <span className="st-leak-k">Leak 1 · the front door</span>
          <b className="st-stat"><Count to={27} start={1.1} suffix="%" /></b>
          <p>of calls to home-service businesses go unanswered. Most callers don&apos;t try again; they call a competitor.</p>
          <em>Invoca</em>
        </div>
        <div className="st-leak st-in" style={{ animationDelay: "1.6s" }}>
          <span className="st-leak-k">Leak 2 · the back office</span>
          <b className="st-stat"><Count to={11.6} start={1.7} decimals={1} /> days</b>
          <p>late, on average, before Canadian small businesses get paid, and <b>27%</b> of small firms say payment delays are their biggest challenge.</p>
          <em>Xero · Payments Canada</em>
        </div>
      </div>
      <blockquote className="st-in" style={{ animationDelay: "2.2s" }}>
        “The owner is the bottleneck. The work stops the phone, the phone stops the work, and the paperwork waits until midnight.”
      </blockquote>
      <p className="st-need st-in" style={{ animationDelay: "2.9s" }}>
        Calls and invoices live in separate tools, so what customers say on the phone (“I’ll pay Friday”, “I already paid”, “that’s wrong”) never reaches the invoice.
        <b> Owners need one assistant that answers, books, invoices and follows up, and only asks them to decide.</b>
      </p>
    </div>
  );
}

export default function Player() {
  const clock = useRef(0) as Clock;
  const world = useRef(0) as Clock;
  const sfx = useRef<Sfx | null>(null);
  const [t, setT] = useState(0);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [chrome, setChrome] = useState(true);
  const base = useRef(0);
  const last = useRef(0);

  const audio = () => { if (!sfx.current) sfx.current = new Sfx(); sfx.current.resume(); return sfx.current; };
  const seek = useCallback((to: number) => {
    sfx.current?.stopAll();
    clock.current = to; world.current = to; last.current = to - 0.0001;
    base.current = performance.now() - to * 1000;
    setT(to);
  }, [clock, world]);

  useEffect(() => {
    if (!playing) return;
    base.current = performance.now() - clock.current * 1000;
    let raf = 0;
    const loop = (now: number) => {
      const cur = Math.min(END, (now - base.current) / 1000);
      const s = sfx.current;
      if (s) for (const [at, fire] of CUES) if (at > last.current && at <= cur) fire(s);
      last.current = cur;
      clock.current = cur;
      world.current = cur >= 38.4 && cur < STORY ? 38.4 : cur; // freeze frame for the last line
      setT(cur);
      if (cur >= END) { setPlaying(false); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, clock, world]);

  const toggle = useCallback(() => {
    audio();
    if (!started) { setStarted(true); seek(0); setPlaying(true); return; }
    if (playing) { sfx.current?.stopAll(); setPlaying(false); } else setPlaying(true);
  }, [started, playing, seek]);
  const restart = useCallback(() => { audio(); setStarted(true); seek(0); setPlaying(true); }, [seek]);
  const toSlide = useCallback(() => { audio(); setStarted(true); seek(STORY); setPlaying(true); }, [seek]);
  const fullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); }
      else if (e.key === "r" || e.key === "R" || e.key === "ArrowLeft") restart();
      else if (e.key === "ArrowRight") toSlide();
      else if (e.key === "m" || e.key === "M") setMuted((m) => { audio().setMuted(!m); return !m; });
      else if (e.key === "f" || e.key === "F") fullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, restart, toSlide]);

  // /story?t=12.6 opens paused at that second (for rehearsing one scene).
  useEffect(() => {
    const at = Number(new URLSearchParams(window.location.search).get("t"));
    if (Number.isFinite(at) && at > 0) { setStarted(true); seek(Math.min(END, at)); }
  }, [seek]);

  useEffect(() => {
    let id = 0;
    const show = () => { setChrome(true); window.clearTimeout(id); id = window.setTimeout(() => setChrome(false), 2200); };
    window.addEventListener("mousemove", show); show();
    return () => { window.removeEventListener("mousemove", show); window.clearTimeout(id); };
  }, []);

  const onSlide = t >= STORY;
  const frozen = t >= 38.4 && t < STORY;
  return (
    <div className="st-root">
      <style>{CSS}</style>
      <div className={`st-stage ${frozen ? "st-frozen" : ""}`} style={{ visibility: onSlide ? "hidden" : "visible" }}>
        <Canvas dpr={[1, 2]} camera={{ fov: 42, position: [0, 2.6, 10.5] }} gl={{ antialias: true }}>
          <World clock={world} />
        </Canvas>
      </div>
      {!onSlide && started && <Overlays t={t} />}
      {onSlide && <Slide />}
      {!started && (
        <button type="button" className="st-title" onClick={toggle}>
          <span className="st-kick">Hackathon · the problem</span>
          <b>Meet Sam.</b>
          <span className="st-sub">A 40-second story from Maple Comfort Heating &amp; Plumbing</span>
          <span className="st-press">Press <span className="st-key">Space</span> or click to start</span>
        </button>
      )}
      <div className={`st-bar ${chrome || !playing ? "on" : ""}`}>
        <button type="button" onClick={toggle}>{playing ? "Pause" : started ? "Play" : "Start"}</button>
        <button type="button" onClick={restart}>Restart</button>
        <button type="button" onClick={toSlide}>Summary slide</button>
        <div className="st-prog" aria-hidden="true"><i style={{ width: `${Math.min(100, (t / STORY) * 100)}%` }} /></div>
        <span className="st-time">{Math.min(STORY, Math.floor(t))}s / {STORY}s</span>
        <button type="button" onClick={() => setMuted((m) => { audio().setMuted(!m); return !m; })}>{muted ? "Unmute" : "Mute"}</button>
        <button type="button" onClick={fullscreen}>Fullscreen</button>
      </div>
    </div>
  );
}

const CSS = `
.st-root { position: fixed; inset: 0; background: #07074e; color: #fff; overflow: hidden; font-family: ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif; user-select: none; }
.st-stage { position: absolute; inset: 0; transition: filter .25s; }
.st-frozen { filter: grayscale(.85) contrast(1.15) brightness(.9); }
.st-frozen::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 22vw rgba(0,0,0,.65); pointer-events: none; }
.st-bubble { position: absolute; transform: translate(-50%, 0); max-width: min(46vw, 640px); padding: 1.1vw 1.6vw; background: #fff; color: #14151c; font-weight: 800; font-size: clamp(16px, 2.05vw, 34px); line-height: 1.2; text-align: center; border: 4px solid #14151c; border-radius: 28px; box-shadow: 0 6px 0 #14151c; animation: st-pop .38s cubic-bezier(.2,1.6,.4,1) both; transition: opacity .15s; }
.st-speech::after { content: ""; position: absolute; left: 50%; bottom: -22px; width: 26px; height: 26px; background: #fff; border-right: 4px solid #14151c; border-bottom: 4px solid #14151c; transform: translateX(-50%) rotate(45deg); }
.st-thought { border-radius: 999px; padding: 1.4vw 2.4vw; font-style: italic; }
.st-dot { position: absolute; background: #fff; border: 4px solid #14151c; border-radius: 50%; }
.st-d1 { width: 26px; height: 26px; left: 46%; bottom: -34px; }
.st-d2 { width: 14px; height: 14px; left: 42%; bottom: -54px; }
.st-voice { background: #fde68a; border-radius: 18px; font-size: clamp(15px, 1.8vw, 30px); }
.st-voice-icon { margin-right: .4em; }
.st-toast { position: absolute; left: 50%; top: 3.5%; transform: translateX(-50%); display: flex; gap: 14px; align-items: center; padding: 14px 22px; min-width: 340px; background: rgba(20,22,30,.92); border-radius: 22px; box-shadow: 0 16px 40px rgba(0,0,0,.35); animation: st-drop .45s cubic-bezier(.2,1.4,.4,1) both; }
.st-toast b { display: block; font-size: 22px; } .st-toast span { font-size: 16px; color: #c7cad6; } .st-toast-ico { font-size: 30px; }
.st-badge { position: absolute; right: 4%; top: 6%; padding: 14px 26px; background: #ef4444; color: #fff; font-weight: 900; font-size: clamp(20px, 2.6vw, 42px); border-radius: 999px; border: 4px solid #14151c; box-shadow: 0 6px 0 #14151c; animation: st-pop .35s cubic-bezier(.2,1.8,.4,1) both; }
.st-clocktag { position: absolute; left: 4%; top: 6%; padding: 10px 20px; border-radius: 14px; background: rgba(255,255,255,.12); font-weight: 800; font-size: clamp(18px, 2vw, 32px); letter-spacing: .02em; animation: st-pop .35s both; }
.st-side { position: absolute; right: 5%; top: 12%; display: flex; flex-direction: column; gap: 22px; align-items: flex-end; }
.st-cal { width: min(26vw, 380px); background: #fff; color: #14151c; border: 4px solid #14151c; border-radius: 22px; box-shadow: 0 8px 0 #14151c; padding: 18px 22px; text-align: center; animation: st-flip .45s cubic-bezier(.2,1.2,.4,1) both; transform-origin: top center; }
.st-cal span { display: block; font-size: 16px; font-weight: 700; color: #6b7280; } .st-cal b { display: block; font-size: clamp(38px, 5vw, 76px); font-weight: 900; line-height: 1; margin: 6px 0; } .st-cal em { font-style: normal; font-weight: 800; color: #dc2626; }
.st-env { position: relative; width: min(26vw, 380px); background: #fffbeb; color: #14151c; border: 4px solid #14151c; border-radius: 16px; box-shadow: 0 8px 0 #14151c; padding: 18px 22px; animation: st-slidein .45s cubic-bezier(.2,1.2,.4,1) both; }
.st-env p { margin: 0; font-size: 16px; color: #4b5563; font-weight: 700; } .st-env b { display: block; font-size: clamp(30px, 3.4vw, 52px); font-weight: 900; margin: 4px 0; }
.st-stamp { position: absolute; right: -6%; top: 26%; padding: 6px 16px; border: 6px solid #dc2626; color: #dc2626; font-weight: 900; font-size: clamp(26px, 3vw, 48px); letter-spacing: .08em; border-radius: 12px; transform: rotate(-14deg); background: rgba(255,255,255,.6); animation: st-stamp .45s cubic-bezier(.3,1.7,.4,1) both; }
.st-bank { width: min(28vw, 400px); background: #0f1220; border: 4px solid #2c3352; border-radius: 34px; padding: 26px; box-shadow: 0 20px 50px rgba(0,0,0,.5); animation: st-slidein .5s cubic-bezier(.2,1.2,.4,1) both; }
.st-bank-k { margin: 0; color: #9aa1b8; font-size: 16px; font-weight: 700; } .st-bank > b { display: block; font-size: clamp(38px, 4.6vw, 70px); font-weight: 900; color: #f87171; margin: 6px 0 10px; }
.st-low { display: inline-block; padding: 6px 14px; border-radius: 999px; background: rgba(248,113,113,.18); color: #fca5a5; font-weight: 800; font-size: 16px; }
.st-pay { margin-top: 20px; padding-top: 16px; border-top: 2px dashed #2c3352; display: flex; justify-content: space-between; gap: 12px; font-size: 18px; font-weight: 800; color: #e5e7eb; animation: st-slidein .5s .7s both; }
.st-caption { position: absolute; left: 50%; bottom: 9%; transform: translateX(-50%); text-align: center; font-weight: 900; font-size: clamp(24px, 3.4vw, 56px); line-height: 1.15; color: #fff; text-shadow: 0 4px 0 #000, 0 0 30px rgba(0,0,0,.6); animation: st-rise .5s cubic-bezier(.2,1.2,.4,1) both; white-space: nowrap; }
.st-wipe { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.st-wipe i { position: absolute; top: -10%; bottom: -10%; left: 0; width: 140%; background: #07074e; border-left: 14px solid #fbbf24; transform: translateX(-110%) skewX(-14deg); animation: st-wipe .72s cubic-bezier(.7,0,.3,1) both; }
.st-title { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; background: radial-gradient(80% 70% at 50% 40%, #13137a 0%, #07074e 70%); color: #fff; border: 0; cursor: pointer; font: inherit; }
.st-title b { font-size: clamp(54px, 8vw, 130px); font-weight: 900; letter-spacing: -.02em; animation: st-pop .6s cubic-bezier(.2,1.6,.4,1) both; }
.st-kick { color: #fbbf24; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: clamp(14px, 1.3vw, 20px); }
.st-sub { font-size: clamp(18px, 1.8vw, 28px); color: #c7cbf0; }
.st-press { margin-top: 26px; font-size: clamp(15px, 1.3vw, 20px); color: #9ea3d6; animation: st-blink 1.6s ease-in-out infinite; }
.st-press .st-key { display: inline-block; margin: 0 4px; padding: 2px 12px; line-height: 1.4; border-radius: 8px; border: 2px solid #9ea3d6; font: inherit; font-weight: 800; vertical-align: baseline; }
.st-slide { position: absolute; inset: 0; background: #07074e; padding: 5vh 7vw; display: flex; flex-direction: column; gap: 2.2vh; font-family: -apple-system, "SF Pro Display", Inter, system-ui, sans-serif; }
.st-slide h1 { margin: 0; font-size: clamp(30px, 3.9vw, 66px); line-height: 1.05; font-weight: 800; letter-spacing: -.02em; max-width: 22ch; }
.st-who { margin: 0; font-size: clamp(15px, 1.35vw, 22px); color: #c7cbf0; max-width: 80ch; } .st-who b { color: #fff; }
.st-leaks { display: grid; grid-template-columns: 1fr 1fr; gap: 2vw; margin-top: 1vh; }
.st-leak { background: #1b2a8c; border: 2px solid rgba(120,160,255,.45); border-radius: 22px; padding: 2.2vh 2vw; }
.st-leak-k { color: #fbbf24; font-weight: 800; font-size: clamp(13px, 1.1vw, 18px); text-transform: uppercase; letter-spacing: .08em; }
.st-stat { display: block; font-size: clamp(40px, 5vw, 84px); font-weight: 900; line-height: 1.05; margin: .6vh 0; font-variant-numeric: tabular-nums; }
.st-leak p { margin: 0; font-size: clamp(14px, 1.3vw, 21px); line-height: 1.35; color: #dfe2ff; } .st-leak em { display: block; margin-top: 1vh; font-size: 13px; color: #9ea3d6; font-style: normal; }
.st-slide blockquote { margin: 1vh 0 0; padding: 1.6vh 1.8vw; border-left: 6px solid #fbbf24; background: rgba(255,255,255,.06); border-radius: 0 16px 16px 0; font-size: clamp(17px, 1.7vw, 28px); font-weight: 700; line-height: 1.3; }
.st-need { margin: 0; font-size: clamp(14px, 1.3vw, 21px); line-height: 1.4; color: #c7cbf0; max-width: 95ch; } .st-need b { color: #fff; }
.st-in { animation: st-rise .6s cubic-bezier(.2,1.1,.3,1) both; }
.st-bar { position: absolute; left: 50%; bottom: 18px; transform: translate(-50%, 20px); display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(10,10,40,.8); border: 1px solid rgba(255,255,255,.15); border-radius: 14px; opacity: 0; transition: opacity .25s, transform .25s; font-family: -apple-system, system-ui, sans-serif; z-index: 5; }
.st-bar.on { opacity: 1; transform: translate(-50%, 0); }
.st-bar button { height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }
.st-bar button:hover { background: rgba(255,255,255,.16); }
.st-prog { width: 180px; height: 6px; border-radius: 99px; background: rgba(255,255,255,.15); overflow: hidden; } .st-prog i { display: block; height: 100%; background: #fbbf24; }
.st-time { font-size: 12px; color: #c7cbf0; font-variant-numeric: tabular-nums; min-width: 64px; text-align: center; }
@keyframes st-pop { from { transform: translate(-50%, 0) scale(.3); opacity: 0; } to { transform: translate(-50%, 0) scale(1); opacity: 1; } }
.st-badge, .st-clocktag { animation-name: st-popb; } @keyframes st-popb { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.st-title b { animation-name: st-popb; }
@keyframes st-drop { from { transform: translate(-50%, -140%); } to { transform: translate(-50%, 0); } }
@keyframes st-flip { from { transform: rotateX(-90deg); opacity: 0; } to { transform: rotateX(0); opacity: 1; } }
@keyframes st-slidein { from { transform: translateX(60%); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes st-stamp { 0% { transform: rotate(-14deg) scale(3); opacity: 0; } 70% { transform: rotate(-14deg) scale(.9); opacity: 1; } 100% { transform: rotate(-14deg) scale(1); } }
@keyframes st-rise { from { transform: translateY(26px); opacity: 0; } to { transform: none; opacity: 1; } }
.st-caption { animation-name: st-risec; } @keyframes st-risec { from { transform: translate(-50%, 30px); opacity: 0; } to { transform: translate(-50%, 0); opacity: 1; } }
@keyframes st-wipe { 0% { transform: translateX(-110%) skewX(-14deg); } 45%, 55% { transform: translateX(-12%) skewX(-14deg); } 100% { transform: translateX(110%) skewX(-14deg); } }
@keyframes st-blink { 50% { opacity: .45; } }
`;
