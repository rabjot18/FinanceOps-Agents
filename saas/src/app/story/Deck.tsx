"use client";
// The problem story as a click-through deck: nine rendered stills, every bubble, alert and sound on the presenter's click,
// then the summary slide. Keys: → / Space / PageDown next · ← / PageUp back · 1–9 jump · Home start · End summary ·
// A autoplay (about 40 s) · M mute · F fullscreen. /story?s=6.2 opens slide 6, step 2.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Sfx } from "./sfx";
import { Fx, Grain, type FxSpec } from "./Fx";

type Cam = { s: number; x: number; y: number };
type Loop = "spray" | "ring" | "clock" | "drone";
type Music = "happy" | "hold" | null;
type Step = {
  hold: number; // seconds per step in autoplay
  cam?: Cam; camDur?: number;
  cue?: (s: Sfx) => void;
  seq?: [number, (s: Sfx) => void, boolean?][]; // [delay, sound, shake?]
  music?: Music; loops?: Loop[];
  shake?: boolean; freeze?: boolean;
};
type Layers = { world?: ReactNode; ui?: ReactNode };
type SlideDef = { id: string; img?: string; fx?: FxSpec[]; camFrom?: Cam; music?: Music; loops?: Loop[]; steps: Step[]; render: (step: number, el: number) => Layers };

const IMG = (n: string) => `/story/${n}.jpg`;
const CLIP = (n: string) => `/story/clips/${n}.mp4`;
const WIDE: Cam = { s: 1, x: 50, y: 50 };
const coin = (s: Sfx) => s.coin();
const buzz = (s: Sfx) => s.buzz();
const flip = (s: Sfx) => s.flip();

function Bubble({ x, y, kind = "speech", w, tx = 50, tail = "down", children }: { x: number; y: number; kind?: "speech" | "thought" | "voice"; w?: number; tx?: number; tail?: "down" | "left"; children: ReactNode }) {
  const style = { left: `${x}%`, top: `${y}%`, "--w": w ? `${w}cqw` : undefined, "--tx": `${tx}%` } as CSSProperties;
  return (
    <div className={`dk-b dk-${kind} ${tail === "left" ? "dk-tl" : ""}`} style={style}>
      {kind === "voice" && <PhoneIcon />}
      {children}
      {kind === "thought" && <><i className="dk-dot dk-d1" /><i className="dk-dot dk-d2" /></>}
    </div>
  );
}
const at = (x: number, y: number, extra: CSSProperties = {}) => ({ left: `${x}%`, top: `${y}%`, ...extra }) as CSSProperties;
const Ripple = ({ x, y, size = 7 }: { x: number; y: number; size?: number }) => (
  <div className="dk-ring" style={at(x, y, { "--r": `${size}cqw` } as CSSProperties)}><i /><i /><i /></div>
);
const Tag = ({ x, y, delay = 0, dark, children }: { x: number; y: number; delay?: number; dark?: boolean; children: ReactNode }) => (
  <div className={`dk-tag ${dark ? "dk-tag-dark" : ""}`} style={at(x, y, { animationDelay: `${delay}s` })}>{children}</div>
);
function PhoneIcon({ off }: { off?: boolean }) {
  return (
    <svg className="dk-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
      {off && <path d="M2 2l20 20" />}
    </svg>
  );
}

// Ambient motion per scene, positioned on each still (x, y in % of the frame; r in frame widths).
const LAMP = "255,196,120";
const FX: Record<string, FxSpec[]> = {
  team: [{ kind: "glow", x: 96, y: 4, r: 0.4, color: "255,240,200", flicker: 0.03, alpha: 0.22 }, { kind: "dust", x0: 0, y0: 0, x1: 100, y1: 75, n: 34, color: "255,248,220" }],
  pipe: [
    { kind: "spray", x: 54.5, y: 59, angle: -106, spread: 20, speed: 0.8, rate: 260 },
    { kind: "spray", x: 54.5, y: 59, angle: -150, spread: 18, speed: 0.4, rate: 70 },
    { kind: "drip", x: 53.5, y: 66, to: 84 },
    { kind: "glow", x: 85, y: 30, r: 0.07, color: "120,255,160", flicker: 0.35, alpha: 0.3 },
  ],
  customer: [{ kind: "spray", x: 86, y: 59, angle: -70, spread: 18, speed: 0.7, rate: 200 }, { kind: "drip", x: 87, y: 66, to: 86 }],
  basement: [{ kind: "glow", x: 16, y: 12, r: 0.13, color: LAMP, flicker: 0.3, alpha: 0.4 }, { kind: "dust", x0: 0, y0: 0, x1: 60, y1: 65, n: 34 }, { kind: "glow", x: 36, y: 47, r: 0.06, color: "120,255,160", flicker: 0.4, alpha: 0.3 }],
  midnight: [{ kind: "glow", x: 49, y: 13, r: 0.22, color: LAMP, flicker: 0.14, alpha: 0.32 }, { kind: "steam", x: 33.5, y: 61 }, { kind: "dust", x0: 28, y0: 12, x1: 72, y1: 75, n: 24 }],
  chasing: [{ kind: "glow", x: 18, y: 25, r: 0.3, color: "255,226,170", flicker: 0.04, alpha: 0.22 }, { kind: "dust", x0: 4, y0: 0, x1: 48, y1: 75, n: 46 }],
  payroll: [{ kind: "glow", x: 15, y: 3, r: 0.15, color: LAMP, flicker: 0.12, alpha: 0.32 }, { kind: "screen", x: 47, y: 62, r: 0.18 }, { kind: "dust", x0: 0, y0: 0, x1: 45, y1: 60, n: 22 }],
  flop: [{ kind: "glow", x: 50, y: 5, r: 0.24, color: LAMP, flicker: 0.16, alpha: 0.34 }, { kind: "paper", n: 4 }, { kind: "dust", x0: 30, y0: 6, x1: 70, y1: 80, n: 22 }],
  eyes: [{ kind: "screen", x: 50, y: 100, r: 0.5 }],
};

const SLIDES: SlideDef[] = [
  { id: "title", steps: [{ hold: 1.2 }], render: () => ({}) },
  {
    id: "team", fx: FX.team, img: "s1-team", music: "happy", camFrom: { s: 2.05, x: 48, y: 24 },
    steps: [
      { hold: 3.0, cam: { s: 1.8, x: 48, y: 26 }, cue: (s) => s.pop() },
      { hold: 2.6, cam: WIDE, camDur: 1.1, cue: (s) => s.whoosh(), seq: [[0.55, (s) => s.pop()], [0.8, (s) => s.pop()], [1.05, (s) => s.pop()]] },
    ],
    render: (st) => ({
      world: st === 1 && <>
        <Tag x={24} y={60} delay={0.5}>Marco</Tag>
        <Tag x={48} y={66} delay={0.75}>Sam · owner</Tag>
        <Tag x={77} y={62} delay={1.0}>Leah</Tag>
      </>,
      ui: st === 0
        ? <Bubble key="hi" x={77} y={9} w={30} tail="left">Hi! I&apos;m Sam. I own Maple Comfort Heating &amp; Plumbing!</Bubble>
        : <Bubble key="team" x={63} y={2} w={30} tx={22}>And this is my team: Marco and Leah!</Bubble>,
    }),
  },
  {
    id: "pipe", fx: FX.pipe, img: "s2-pipe", music: "happy", loops: ["spray", "ring"], camFrom: WIDE,
    steps: [
      { hold: 1.8, cam: { s: 1.06, x: 62, y: 40 } },
      { hold: 2.6, cam: { s: 1.14, x: 30, y: 40 }, cue: (s) => s.pop() },
    ],
    render: (st) => ({
      world: <><Ripple x={85} y={30} /><Tag x={81} y={15} dark>Incoming call</Tag></>,
      ui: st === 1 && <Bubble kind="thought" x={61} y={3} w={36} tx={12}>OMG I can&apos;t answer right now… I&apos;m literally holding back a flood!</Bubble>,
    }),
  },
  {
    id: "customer", fx: FX.customer, img: "s3-customer", camFrom: WIDE,
    steps: [
      { hold: 2.0, cam: { s: 1.03, x: 30, y: 40 }, cue: (s) => s.ding(), seq: [[0.45, (s) => s.sadTrombone()]] },
      { hold: 1.8, cam: { s: 1.45, x: 41, y: 40 }, cue: (s) => s.vanZoom(), seq: [[0.25, coin], [0.5, coin], [0.75, coin]] },
    ],
    render: (st) => ({
      world: st === 1 && <>{[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className="dk-coin" style={{ "--x0": `${27 + i}%`, "--y0": `${58 - i}%`, "--x1": "41%", "--y1": "37%", animationDelay: `${0.2 + i * 0.16}s` } as CSSProperties}>$</i>
      ))}</>,
      ui: <>
        <div className="dk-toast" style={at(78, 4)}><span className="dk-toast-ico"><PhoneIcon off /></span><div><b>Missed call</b><span>(416) 555-0150 · just now</span></div></div>
        {st === 0 && <Bubble x={25} y={3} w={28} tx={45}>No answer… I&apos;ll try someone else.</Bubble>}
        {st === 1 && <div className="dk-chip dk-chip-red" style={at(25, 84)}>She booked the other guy</div>}
      </>,
    }),
  },
  {
    id: "basement", fx: FX.basement, img: "s4-basement", camFrom: { s: 1.06, x: 40, y: 40 },
    steps: [
      { hold: 2.4, cam: WIDE, camDur: 2.4, cue: buzz, shake: true, seq: [[0.8, buzz, true], [1.6, buzz, true]] },
      { hold: 1.4, cue: (s) => s.pop() },
    ],
    render: (st, el) => {
      const missed = st > 0 || el >= 1.6 ? 9 : el >= 0.8 ? 5 : 3;
      return {
        world: <Ripple x={36} y={47} size={5} />,
        ui: <>
          <div key={missed} className="dk-badge" style={at(85, 5)}>{missed} missed calls</div>
          {st === 1 && <Bubble kind="thought" x={45} y={1.5} tx={12}>Who keeps calling?!</Bubble>}
        </>,
      };
    },
  },
  {
    id: "midnight", fx: FX.midnight, img: "s5-midnight", loops: ["clock"], camFrom: WIDE,
    steps: [
      { hold: 1.2, cam: { s: 1.04, x: 50, y: 50 }, camDur: 2 },
      { hold: 2.4, cam: { s: 1.1, x: 40, y: 45 }, cue: (s) => s.rustle() },
      { hold: 1.6, cam: { s: 1.7, x: 86, y: 70 }, cue: (s) => s.slideWhistle() },
    ],
    render: (st) => ({
      world: <Tag x={79} y={36} dark>11:47 pm</Tag>,
      ui: <>
        {st === 1 && <Bubble x={24} y={2} w={34} tx={74}>Did I invoice the furnace job on Tuesday? Did they even pay?</Bubble>}
        {st === 2 && <div className="dk-sticky" style={at(62, 30)}>Invoice Alex M.<br />furnace job, Tue!</div>}
      </>,
    }),
  },
  {
    id: "chasing", fx: FX.chasing, img: "s6-chasing", camFrom: { s: 1.05, x: 40, y: 30 },
    steps: [
      { hold: 2.8, cam: WIDE, camDur: 2.5, cue: flip, seq: [[0.7, flip], [1.4, flip], [1.85, (s) => s.whoosh()], [2.25, (s) => s.stamp(), true]] },
      { hold: 1.6, music: "hold" },
      { hold: 1.0, music: "hold", cue: (s) => s.pop() },
      { hold: 1.2, music: null, loops: ["drone"], cue: (s) => s.pop() },
    ],
    render: (st, el) => {
      const done = st > 0;
      const day = done || el >= 1.4 ? 45 : el >= 0.7 ? 30 : 14;
      return {
        ui: <>
          <div className="dk-side" style={at(83, 6)}>
            <div key={day} className="dk-cal"><span>Invoice sent</span><b>Day {day}</b><em>still unpaid</em></div>
            {(done || el >= 1.85) && (
              <div className="dk-env">
                <p>Invoice #1042</p><b>$149.00</b><p>Alex Morgan · furnace repair</p>
                {(done || el >= 2.25) && <span className="dk-stamp">OVERDUE</span>}
              </div>
            )}
          </div>
          {st === 1 && <Bubble x={18} y={2} w={30} tx={72}>Hi, just following up on that invoice… again.</Bubble>}
          {st >= 2 && <Bubble kind="voice" x={15} y={36} w={22}>I already paid?!</Bubble>}
          {st === 3 && <Bubble kind="thought" x={61} y={4} tx={10}>…did they?</Bubble>}
        </>,
      };
    },
  },
  {
    id: "payroll", fx: FX.payroll, img: "s7-payroll", loops: ["drone"], camFrom: { s: 1.08, x: 46, y: 60 },
    steps: [
      { hold: 1.3, cam: WIDE, camDur: 2.2, cue: (s) => s.whoosh() },
      { hold: 1.2, cue: (s) => s.thud() },
      { hold: 2.1, cue: (s) => s.pop() },
    ],
    render: (st) => ({
      ui: <>
        <div className="dk-bank" style={at(83, 38)}>
          <p className="dk-bank-k">Business account</p>
          <b>$312.40</b>
          <span className="dk-low">Low balance</span>
          {st >= 1 && <div className="dk-row"><span>Payroll · Friday</span><b>−$4,860.00</b></div>}
          {st >= 2 && <div className="dk-row dk-owed"><span>Unpaid invoices (9)</span><b>$6,215.00</b></div>}
        </div>
        {st === 2 && <Bubble kind="thought" x={36} y={1} w={32} tx={30}>I&apos;ve done the work… where&apos;s the money?</Bubble>}
      </>,
    }),
  },
  {
    id: "flop", fx: FX.flop, img: "s8-flop", camFrom: { s: 1.06, x: 50, y: 50 },
    steps: [
      { hold: 2.7, cam: WIDE, camDur: 0.5, cue: (s) => { s.thud(); s.rustle(); }, shake: true },
      { hold: 2.3, cue: (s) => s.scratch(), freeze: true },
    ],
    render: (st) => ({
      ui: <>
        <Bubble x={25} y={4} w={38} tx={80}>I&apos;m great at fixing pipes. Not at being a receptionist AND an accountant.</Bubble>
        {st === 1 && <div className="dk-caption">Every missed call is lost work.<br />Every late invoice is lost cash.</div>}
      </>,
    }),
  },
  {
    id: "eyes", fx: FX.eyes, img: "s9-eyes", camFrom: WIDE,
    steps: [{ hold: 3.4, cam: { s: 1.14, x: 50, y: 46 }, camDur: 6, seq: [[1.1, (s) => s.tick()]] }],
    render: (_st, el) => ({
      ui: el >= 1.1 && <div className="dk-caption">Sam isn&apos;t bad at business.<br />He&apos;s one person doing three jobs.</div>,
    }),
  },
  { id: "summary", steps: [{ hold: 2 }, { hold: 3, cue: (s) => s.pop() }, { hold: 3, cue: (s) => s.pop() }, { hold: 5, cue: (s) => s.pop() }], render: () => ({}) },
];
const LAST = SLIDES.length - 1;

function Count({ to, suffix = "", decimals = 0 }: { to: number; suffix?: string; decimals?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; const t0 = performance.now() + 150;
    const tick = (now: number) => { const k = Math.max(0, Math.min(1, (now - t0) / 900)); setV(to * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v.toFixed(decimals)}{suffix}</>;
}

function Summary({ step }: { step: number }) {
  return (
    <div className="dk-slide">
      <p className="dk-kick dk-in">The problem · user insight</p>
      <h1 className="dk-in">Small service businesses lose money at both ends of every job</h1>
      <p className="dk-who dk-in"><b>Who:</b> owner-operators of small service businesses (trades, salons, clinics) with 2–10 people. The owner does the work <i>and</i> all the admin.</p>
      <div className="dk-leaks">
        {step >= 1 && (
          <div className="dk-leak dk-in">
            <span className="dk-leak-k">Leak 1 · the front door</span>
            <b className="dk-stat"><Count to={27} suffix="%" /></b>
            <p>of calls to home-service businesses go unanswered. Most callers don&apos;t try again; they call a competitor.</p>
            <em>Invoca</em>
          </div>
        )}
        {step >= 2 && (
          <div className="dk-leak dk-in">
            <span className="dk-leak-k">Leak 2 · the back office</span>
            <b className="dk-stat"><Count to={11.6} decimals={1} /> days</b>
            <p>late, on average, before Canadian small businesses get paid, and <b>27%</b> of small firms say payment delays are their biggest challenge.</p>
            <em>Xero · Payments Canada</em>
          </div>
        )}
      </div>
      {step >= 3 && <>
        <blockquote className="dk-in">“The owner is the bottleneck. The work stops the phone, the phone stops the work, and the paperwork waits until midnight.”</blockquote>
        <p className="dk-need dk-in" style={{ animationDelay: ".35s" }}>
          Calls and invoices live in separate tools, so what customers say on the phone (“I’ll pay Friday”, “I already paid”, “that’s wrong”) never reaches the invoice.
          <b> Owners need one assistant that answers, books, invoices and follows up, and only asks them to decide.</b>
        </p>
      </>}
    </div>
  );
}

const LOOP_START: Record<Loop, (s: Sfx) => void> = { spray: (s) => s.startSpray(), ring: (s) => s.startRinging(), clock: (s) => s.startTicking(), drone: (s) => s.startDrone() };

// A step without its own camera keeps the last camera set earlier on the slide.
function lastCam(slide: SlideDef, step: number): Cam {
  for (let i = step; i >= 0; i--) { const c = slide.steps[i].cam; if (c) return c; }
  return WIDE;
}

function TitleCard() {
  return (
    <div className="dk-title">
      <div className="dk-back" style={{ backgroundImage: `url(${IMG("s1-team")})` }} />
      <span className="dk-kick">Hackathon · the problem</span>
      <b>Meet Sam.</b>
      <span className="dk-sub">A 40-second story from Maple Comfort Heating &amp; Plumbing</span>
      <span className="dk-press">Click or press <span className="dk-key">→</span> to start</span>
    </div>
  );
}

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export default function Deck() {
  const [pos, setPos] = useState({ slide: 0, step: 0 });
  const [stepAt, setStepAt] = useState(0);
  const [now, setNow] = useState(0);
  const [out, setOut] = useState<{ key: number; slide: number; transform: string } | null>(null);
  const [clips, setClips] = useState<Set<string>>(() => new Set());
  const [auto, setAuto] = useState(false);
  const [muted, setMuted] = useState(false);
  const [chrome, setChrome] = useState(true);
  const sfx = useRef<Sfx | null>(null);
  const timers = useRef<number[]>([]);
  const music = useRef<Music>(null);
  const loops = useRef(new Set<Loop>());
  const shakeRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(pos);
  const stepAtRef = useRef(stepAt);
  const autoRef = useRef(auto);
  const cam = useRef({ from: WIDE, to: WIDE, start: 0, dur: 0, slideAt: 0 });
  const mouse = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const outKey = useRef(0);
  const outTimer = useRef(0);
  useEffect(() => { posRef.current = pos; stepAtRef.current = stepAt; autoRef.current = auto; });

  const audio = () => { if (!sfx.current) sfx.current = new Sfx(); sfx.current.resume(); return sfx.current; };
  const shake = () => shakeRef.current?.animate(
    [{ transform: "translate(0,0)" }, { transform: "translate(-1.1%,.6%) rotate(-.3deg)" }, { transform: "translate(.9%,-.7%) rotate(.25deg)" }, { transform: "translate(-.5%,.35%)" }, { transform: "translate(.2%,-.1%)" }, { transform: "translate(0,0)" }],
    { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)" },
  );

  // The camera: eased moves between framings, a slow continuous push-in, a gentle handheld sway and mouse parallax.
  const camNow = (t: number): Cam => {
    const c = cam.current;
    const e = c.dur <= 0 ? 1 : ease(Math.min(1, Math.max(0, (t - c.start) / (c.dur * 1000))));
    return { s: c.from.s + (c.to.s - c.from.s) * e, x: c.from.x + (c.to.x - c.from.x) * e, y: c.from.y + (c.to.y - c.from.y) * e };
  };
  const camTransform = (t: number) => {
    const c = camNow(t), m = mouse.current, sec = t / 1000;
    const s = c.s * 1.035 * (1 + 0.04 * (1 - Math.exp(-(t - cam.current.slideAt) / 9000)));
    const hx = 0.28 * Math.sin(sec * 0.6) + 0.16 * Math.sin(sec * 1.37 + 1.3);
    const hy = 0.22 * Math.sin(sec * 0.45 + 0.7) + 0.13 * Math.sin(sec * 1.1 + 2.1);
    const lo = 100 * (1 - s);
    const tx = Math.min(0, Math.max(lo, c.x * (1 - s) + hx - m.sx * 0.9));
    const ty = Math.min(0, Math.max(lo, c.y * (1 - s) + hy - m.sy * 0.6));
    return `translate(${tx.toFixed(3)}%, ${ty.toFixed(3)}%) scale(${s.toFixed(4)}) rotate(${(0.12 * Math.sin(sec * 0.33)).toFixed(3)}deg)`;
  };

  // Bring music and looping sounds in line with the step being shown.
  const syncAudio = (sl: number, st: number) => {
    const s = sfx.current; if (!s) return;
    const slide = SLIDES[sl], step = slide.steps[st];
    const wantMusic = step.music !== undefined ? step.music : slide.music ?? null;
    if (wantMusic !== music.current) { if (wantMusic) s.startMusic(wantMusic); else s.stopMusic(); music.current = wantMusic; }
    const want = new Set(step.loops ?? slide.loops ?? []);
    for (const l of [...loops.current]) if (!want.has(l)) { s.stop(l); loops.current.delete(l); }
    for (const l of want) if (!loops.current.has(l)) { LOOP_START[l](s); loops.current.add(l); }
  };

  const enter = useCallback((sl: number, st: number, forward: boolean, newSlide = false) => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
    const slide = SLIDES[sl], step = slide.steps[st];
    const t = performance.now();
    const to = lastCam(slide, st);
    cam.current = {
      from: newSlide ? slide.camFrom ?? to : camNow(t),
      to, start: t,
      dur: newSlide ? (slide.camFrom ? step.camDur ?? 2.2 : 0) : forward ? step.camDur ?? 1.4 : 0.9,
      slideAt: newSlide ? t : cam.current.slideAt,
    };
    posRef.current = { slide: sl, step: st };
    stepAtRef.current = forward ? t : t - 1e5; // going back shows the finished state, silently
    setPos(posRef.current);
    setStepAt(stepAtRef.current);
    syncAudio(sl, st);
    if (!forward) return;
    const s = sfx.current;
    if (s && step.cue) step.cue(s);
    if (step.shake) shake();
    for (const [delay, fire, shakes] of step.seq ?? []) {
      timers.current.push(window.setTimeout(() => { if (sfx.current) fire(sfx.current); if (shakes) shake(); }, delay * 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slides crossfade: the outgoing frame lingers on top, drifting forward and softening as it fades.
  const changeSlide = useCallback((sl: number, st: number, forward: boolean) => {
    const cur = posRef.current.slide;
    if (forward) sfx.current?.whoosh();
    outKey.current += 1;
    setOut({ key: outKey.current, slide: cur, transform: camTransform(performance.now()) });
    window.clearTimeout(outTimer.current);
    outTimer.current = window.setTimeout(() => setOut(null), 1100);
    enter(sl, st, forward, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enter]);

  const next = useCallback(() => {
    audio();
    const { slide, step } = posRef.current;
    if (step < SLIDES[slide].steps.length - 1) enter(slide, step + 1, true);
    else if (slide < LAST) changeSlide(slide + 1, 0, true);
  }, [enter, changeSlide]);
  const prev = useCallback(() => {
    audio();
    const { slide, step } = posRef.current;
    if (step > 0) enter(slide, step - 1, false);
    else if (slide > 0) changeSlide(slide - 1, SLIDES[slide - 1].steps.length - 1, false);
  }, [enter, changeSlide]);
  const jump = useCallback((sl: number) => { audio(); changeSlide(Math.max(0, Math.min(LAST, sl)), 0, true); }, [changeSlide]);
  const toggleMute = () => setMuted((m) => { audio().setMuted(!m); return !m; });
  const fullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); };

  // One frame clock drives the camera, timed sequences inside a step, and autoplay.
  useEffect(() => {
    let raf = 0;
    const loop = (t: number) => {
      const m = mouse.current;
      m.sx += (m.x - m.sx) * 0.04; m.sy += (m.y - m.sy) * 0.04;
      setNow(t);
      const { slide, step } = posRef.current;
      if (autoRef.current && (t - stepAtRef.current) / 1000 >= SLIDES[slide].steps[step].hold) {
        if (slide === LAST && step === SLIDES[slide].steps.length - 1) setAuto(false); else next();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "ArrowRight" || k === " " || k === "Enter" || k === "PageDown") { e.preventDefault(); next(); }
      else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); prev(); }
      else if (k === "Home") jump(0);
      else if (k === "End") jump(LAST);
      else if (/^[1-9]$/.test(k)) jump(Number(k));
      else if (k === "a" || k === "A") { audio(); setAuto((a) => !a); }
      else if (k === "m" || k === "M") toggleMute();
      else if (k === "f" || k === "F") fullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, jump]);

  // /story?s=6.2 opens slide 6 at step 2, finished and silent (for rehearsing one scene).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("s");
    if (!q) return;
    const [a, b] = q.split(".").map(Number);
    if (Number.isFinite(a) && a > 0 && a <= LAST) enter(a, Math.max(0, Math.min(SLIDES[a].steps.length - 1, Number.isFinite(b) ? b : 0)), false, true);
  }, [enter]);

  // Preload every still, and play public/story/clips/<still>.mp4 instead for any still listed in clips/index.json.
  useEffect(() => {
    let alive = true;
    for (const s of SLIDES) if (s.img) { const i = new Image(); i.src = IMG(s.img); }
    // public/story/clips/index.json lists the stills that have a clip, e.g. ["s2-pipe", "s8-flop"].
    fetch("/story/clips/index.json").then((r) => (r.ok ? r.json() : [])).then((list: unknown) => {
      if (alive && Array.isArray(list)) setClips(new Set(list.filter((x): x is string => typeof x === "string")));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let id = 0;
    const move = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth - 0.5) * 2; mouse.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
      setChrome(true); window.clearTimeout(id); id = window.setTimeout(() => setChrome(false), 2200);
    };
    window.addEventListener("mousemove", move);
    id = window.setTimeout(() => setChrome(false), 2200);
    return () => { window.removeEventListener("mousemove", move); window.clearTimeout(id); sfx.current?.stopAll(); };
  }, []);

  const slide = SLIDES[pos.slide];
  const step = slide.steps[pos.step];
  const el = Math.max(0, (now - stepAt) / 1000);
  const layers = slide.render(pos.step, el);
  const hasClip = !!slide.img && clips.has(slide.img);
  const m = mouse.current;
  const outSlide = out ? SLIDES[out.slide] : null;

  return (
    <div className="dk-root" onClick={next}>
      <style>{CSS}</style>
      {slide.img && <div className="dk-back" style={{ backgroundImage: `url(${IMG(slide.img)})` }} />}
      {slide.id === "title" && <TitleCard />}
      {slide.img && (
        <div className={`dk-frame ${step.freeze ? "dk-frozen" : ""}`}>
          <div className="dk-shake" ref={shakeRef}>
            <div key={slide.id} className="dk-cam" style={{ transform: camTransform(now || performance.now()) }}>
              {hasClip
                ? <video className="dk-media" src={CLIP(slide.img)} poster={IMG(slide.img)} autoPlay muted loop playsInline />
                : <img className="dk-media" src={IMG(slide.img)} alt="" draggable={false} />}
              {!hasClip && slide.fx && <Fx specs={slide.fx} />}
              <div className="dk-world">{layers.world}</div>
            </div>
            <div className="dk-vig" />
            <div className="dk-ui" style={{ transform: `translate(${(-m.sx * 1.3).toFixed(3)}%, ${(-m.sy * 0.9).toFixed(3)}%)` }}>{layers.ui}</div>
            <Grain />
          </div>
        </div>
      )}
      {slide.id === "summary" && <Summary step={pos.step} />}
      {out && outSlide && (
        <div key={out.key} className="dk-out">
          {outSlide.img
            ? <div className="dk-frame dk-outframe"><div className="dk-cam" style={{ transform: out.transform }}><img className="dk-media" src={IMG(outSlide.img)} alt="" /></div><div className="dk-vig" /></div>
            : outSlide.id === "title" ? <TitleCard /> : <div className="dk-outsolid" />}
        </div>
      )}
      <div className={`dk-bar ${chrome ? "on" : ""}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={prev} aria-label="Back">←</button>
        <button type="button" onClick={next} aria-label="Next">→</button>
        <div className="dk-dots">{SLIDES.map((s, i) => <button type="button" key={s.id} className={i === pos.slide ? "on" : ""} onClick={() => jump(i)} aria-label={`Slide ${i}`} />)}</div>
        <span className="dk-count">{pos.slide} / {LAST} · step {pos.step + 1}/{slide.steps.length}</span>
        <button type="button" className={auto ? "on" : ""} onClick={() => { audio(); setAuto((a) => !a); }}>Autoplay</button>
        <button type="button" onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
        <button type="button" onClick={fullscreen}>Fullscreen</button>
      </div>
    </div>
  );
}

const CSS = `
.dk-root { position: fixed; inset: 0; background: #07074e; color: #fff; overflow: hidden; font-family: ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif; user-select: none; cursor: pointer; }
.dk-back { position: absolute; inset: -60px; background-size: cover; background-position: center; filter: blur(40px) brightness(.42) saturate(1.2); transform: scale(1.1); }
.dk-frame { position: absolute; left: 50%; top: 50%; width: min(100vw, 177.78vh); aspect-ratio: 16 / 9; transform: translate(-50%, -50%); container-type: inline-size; overflow: hidden; box-shadow: 0 30px 90px rgba(0,0,0,.5); transition: filter .2s; }
.dk-shake, .dk-cam, .dk-world, .dk-ui, .dk-vig { position: absolute; inset: 0; }
.dk-media, .dk-fx, .dk-grain { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.dk-media { object-fit: cover; }
.dk-fx { pointer-events: none; }
.dk-grain { opacity: .07; mix-blend-mode: overlay; pointer-events: none; }
.dk-vig { pointer-events: none; background: radial-gradient(ellipse 75% 70% at 50% 46%, transparent 55%, rgba(0,0,0,.34) 100%); }
.dk-ui { will-change: transform; }
.dk-out { position: absolute; inset: 0; z-index: 4; pointer-events: none; animation: dk-outfade .95s cubic-bezier(.4,0,.2,1) both; }
.dk-outframe { animation: dk-outzoom .95s cubic-bezier(.4,0,.2,1) both; box-shadow: none; }
.dk-outsolid { position: absolute; inset: 0; background: #07074e; }
.dk-cam { transform-origin: 0 0; will-change: transform; backface-visibility: hidden; }
.dk-frozen .dk-cam { filter: grayscale(.9) contrast(1.12) brightness(.85); transition: filter .15s; }
.dk-frozen .dk-shake::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 18cqw rgba(0,0,0,.7); pointer-events: none; }

.dk-b { position: absolute; transform: translate(-50%, 0); width: max-content; max-width: var(--w, 34cqw); padding: 1.05cqw 1.6cqw; background: #fff; color: #14151c; font-weight: 800; font-size: 1.8cqw; line-height: 1.22; text-align: center; text-wrap: balance; border: .26cqw solid #14151c; border-radius: 1.8cqw; box-shadow: 0 .4cqw 0 #14151c, 0 1.4cqw 3cqw rgba(0,0,0,.28); animation: dk-pop .5s cubic-bezier(.18,1.45,.4,1) both, dk-bob 3.4s .5s ease-in-out infinite alternate; }
.dk-speech::after { content: ""; position: absolute; left: var(--tx); bottom: -1.05cqw; width: 1.7cqw; height: 1.7cqw; background: #fff; border-right: .26cqw solid #14151c; border-bottom: .26cqw solid #14151c; transform: translateX(-50%) rotate(45deg); }
.dk-tl::after { left: -1cqw; top: 50%; bottom: auto; transform: translateY(-50%) rotate(135deg); }
.dk-thought { border-radius: 99cqw; padding: 1.3cqw 2.3cqw; }
.dk-dot { position: absolute; left: var(--tx); background: #fff; border: .26cqw solid #14151c; border-radius: 50%; }
.dk-d1 { width: 1.7cqw; height: 1.7cqw; bottom: -2.2cqw; }
.dk-d2 { width: .95cqw; height: .95cqw; bottom: -3.6cqw; margin-left: -1.3cqw; }
.dk-voice { background: #fde68a; border-radius: 1.2cqw; display: inline-flex; align-items: center; gap: .7cqw; }
.dk-ico { width: 1.6cqw; height: 1.6cqw; flex: none; }

.dk-tag { position: absolute; transform: translate(-50%, 0); padding: .45cqw 1.1cqw; border-radius: 99cqw; background: #fff; color: #14151c; font-weight: 800; font-size: 1.45cqw; white-space: nowrap; border: .2cqw solid #14151c; box-shadow: 0 .3cqw 0 #14151c; animation: dk-pop .45s cubic-bezier(.2,1.5,.4,1) both; }
.dk-tag-dark { background: rgba(14,16,28,.86); color: #fff; border-color: rgba(255,255,255,.25); box-shadow: 0 .6cqw 1.6cqw rgba(0,0,0,.35); }
.dk-ring { position: absolute; width: 0; height: 0; }
.dk-ring i { position: absolute; left: calc(var(--r) / -2); top: calc(var(--r) / -2); width: var(--r); height: var(--r); border-radius: 50%; border: .3cqw solid #4ade80; box-shadow: 0 0 1.2cqw #4ade80; opacity: 0; animation: dk-ring 1.5s ease-out infinite; }
.dk-ring i:nth-child(2) { animation-delay: .5s; } .dk-ring i:nth-child(3) { animation-delay: 1s; }
.dk-coin { position: absolute; width: 2.4cqw; height: 2.4cqw; margin: -1.2cqw 0 0 -1.2cqw; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff3b0, #f5b301 55%, #b77900); color: #7a4f00; font-style: normal; font-weight: 900; font-size: 1.4cqw; display: grid; place-items: center; box-shadow: 0 .3cqw .8cqw rgba(0,0,0,.35); animation: dk-coin 1s cubic-bezier(.5,0,.6,1) both; }

.dk-toast { position: absolute; transform: translate(-50%, 0); display: flex; gap: 1cqw; align-items: center; padding: 1cqw 1.6cqw; background: rgba(20,22,30,.92); border-radius: 1.6cqw; box-shadow: 0 1.2cqw 3cqw rgba(0,0,0,.35); animation: dk-drop .45s cubic-bezier(.2,1.4,.4,1) both; white-space: nowrap; }
.dk-toast b { display: block; font-size: 1.6cqw; } .dk-toast span { font-size: 1.15cqw; color: #c7cad6; }
.dk-toast-ico { width: 3cqw; height: 3cqw; border-radius: 50%; display: grid; place-items: center; background: #ef4444; color: #fff; }
.dk-chip { position: absolute; transform: translate(-50%, 0); padding: .8cqw 1.6cqw; border-radius: 99cqw; font-weight: 900; font-size: 1.7cqw; white-space: nowrap; animation: dk-pop .4s .5s cubic-bezier(.2,1.7,.4,1) both; }
.dk-chip-red { background: #ef4444; color: #fff; border: .24cqw solid #14151c; box-shadow: 0 .4cqw 0 #14151c; }
.dk-badge { position: absolute; transform: translate(-50%, 0); padding: .9cqw 1.8cqw; background: #ef4444; color: #fff; font-weight: 900; font-size: 2.4cqw; white-space: nowrap; border-radius: 99cqw; border: .28cqw solid #14151c; box-shadow: 0 .45cqw 0 #14151c; animation: dk-pop .35s cubic-bezier(.2,1.8,.4,1) both; font-variant-numeric: tabular-nums; }
.dk-sticky { position: absolute; transform: translate(-50%, 0) rotate(-6deg); padding: 1.4cqw 1.8cqw; background: #fde047; color: #3f3a10; font-family: "Marker Felt", "Comic Sans MS", ui-rounded, sans-serif; font-size: 2cqw; line-height: 1.2; box-shadow: 0 1cqw 2cqw rgba(0,0,0,.35); animation: dk-sticky 2.1s cubic-bezier(.4,0,.6,1) both; }

.dk-side { position: absolute; transform: translate(-50%, 0); display: flex; flex-direction: column; gap: 1.6cqw; align-items: center; perspective: 60cqw; }
.dk-cal { width: 22cqw; background: #fff; color: #14151c; border: .28cqw solid #14151c; border-radius: 1.6cqw; box-shadow: 0 .55cqw 0 #14151c; padding: 1.2cqw 1.6cqw; text-align: center; animation: dk-flip .45s cubic-bezier(.2,1.2,.4,1) both; transform-origin: top center; }
.dk-cal span { display: block; font-size: 1.15cqw; font-weight: 700; color: #6b7280; } .dk-cal b { display: block; font-size: 4.6cqw; font-weight: 900; line-height: 1; margin: .4cqw 0; font-variant-numeric: tabular-nums; } .dk-cal em { font-style: normal; font-weight: 800; font-size: 1.3cqw; color: #dc2626; }
.dk-env { position: relative; width: 22cqw; background: #fffbeb; color: #14151c; border: .28cqw solid #14151c; border-radius: 1.2cqw; box-shadow: 0 .55cqw 0 #14151c; padding: 1.2cqw 1.6cqw; animation: dk-slidein .45s cubic-bezier(.2,1.2,.4,1) both; }
.dk-env p { margin: 0; font-size: 1.15cqw; color: #4b5563; font-weight: 700; } .dk-env b { display: block; font-size: 3.2cqw; font-weight: 900; margin: .3cqw 0; }
.dk-stamp { position: absolute; right: -9%; bottom: -16%; padding: .3cqw 1cqw; border: .45cqw solid #dc2626; color: #dc2626; font-weight: 900; font-size: 2.4cqw; letter-spacing: .08em; border-radius: .8cqw; transform: rotate(-12deg); background: rgba(255,255,255,.7); animation: dk-stamp .45s cubic-bezier(.3,1.7,.4,1) both; }
.dk-bank { position: absolute; transform: translate(-50%, 0); width: 27cqw; background: rgba(15,18,32,.94); border: .28cqw solid #2c3352; border-radius: 2.2cqw; padding: 1.8cqw; box-shadow: 0 1.6cqw 4cqw rgba(0,0,0,.5); animation: dk-pop .5s cubic-bezier(.2,1.3,.4,1) both; }
.dk-bank-k { margin: 0; color: #9aa1b8; font-size: 1.2cqw; font-weight: 700; } .dk-bank > b { display: block; font-size: 4.4cqw; font-weight: 900; color: #f87171; margin: .4cqw 0 .7cqw; font-variant-numeric: tabular-nums; }
.dk-low { display: inline-block; padding: .4cqw 1cqw; border-radius: 99cqw; background: rgba(248,113,113,.18); color: #fca5a5; font-weight: 800; font-size: 1.15cqw; }
.dk-row { margin-top: 1.3cqw; padding-top: 1.1cqw; border-top: .15cqw dashed #2c3352; display: flex; justify-content: space-between; gap: 1cqw; font-size: 1.3cqw; font-weight: 800; color: #e5e7eb; animation: dk-slidein .45s cubic-bezier(.2,1.2,.4,1) both; font-variant-numeric: tabular-nums; }
.dk-owed b { color: #fbbf24; }
.dk-caption { position: absolute; left: 50%; bottom: 7%; transform: translateX(-50%); text-align: center; font-weight: 900; font-size: 3.4cqw; line-height: 1.15; color: #fff; white-space: nowrap; text-shadow: 0 .3cqw 0 #000, 0 0 2.4cqw rgba(0,0,0,.7); animation: dk-risec .6s cubic-bezier(.2,1.2,.4,1) both; }


.dk-title { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; overflow: hidden; }
.dk-title > :not(.dk-back) { position: relative; }
.dk-title b { font-size: clamp(54px, 8vw, 130px); font-weight: 900; letter-spacing: -.02em; text-shadow: 0 6px 30px rgba(0,0,0,.4); animation: dk-popc .6s cubic-bezier(.2,1.6,.4,1) both; }
.dk-kick { color: #fbbf24; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: clamp(14px, 1.3vw, 20px); }
.dk-sub { font-size: clamp(18px, 1.8vw, 28px); color: #dfe2ff; }
.dk-press { margin-top: 26px; font-size: clamp(15px, 1.3vw, 20px); color: #c7cbf0; animation: dk-blink 1.6s ease-in-out infinite; }
.dk-key { display: inline-block; margin: 0 4px; padding: 0 10px; line-height: 1.5; border-radius: 8px; border: 2px solid #c7cbf0; font-weight: 800; }

.dk-slide { position: absolute; inset: 0; background: #07074e; padding: 5vh 7vw; display: flex; flex-direction: column; gap: 2.2vh; font-family: -apple-system, "SF Pro Display", Inter, system-ui, sans-serif; }
.dk-slide h1 { margin: 0; font-size: clamp(30px, 3.9vw, 66px); line-height: 1.05; font-weight: 800; letter-spacing: -.02em; max-width: 22ch; }
.dk-who { margin: 0; font-size: clamp(15px, 1.35vw, 22px); color: #c7cbf0; max-width: 80ch; } .dk-who b { color: #fff; }
.dk-leaks { display: grid; grid-template-columns: 1fr 1fr; gap: 2vw; margin-top: 1vh; min-height: 24vh; }
.dk-leak { background: #1b2a8c; border: 2px solid rgba(120,160,255,.45); border-radius: 22px; padding: 2.2vh 2vw; }
.dk-leak-k { color: #fbbf24; font-weight: 800; font-size: clamp(13px, 1.1vw, 18px); text-transform: uppercase; letter-spacing: .08em; }
.dk-stat { display: block; font-size: clamp(40px, 5vw, 84px); font-weight: 900; line-height: 1.05; margin: .6vh 0; font-variant-numeric: tabular-nums; }
.dk-leak p { margin: 0; font-size: clamp(14px, 1.3vw, 21px); line-height: 1.35; color: #dfe2ff; } .dk-leak em { display: block; margin-top: 1vh; font-size: 13px; color: #9ea3d6; font-style: normal; }
.dk-slide blockquote { margin: 1vh 0 0; padding: 1.6vh 1.8vw; border-left: 6px solid #fbbf24; background: rgba(255,255,255,.06); border-radius: 0 16px 16px 0; font-size: clamp(17px, 1.7vw, 28px); font-weight: 700; line-height: 1.3; }
.dk-need { margin: 0; font-size: clamp(14px, 1.3vw, 21px); line-height: 1.4; color: #c7cbf0; max-width: 95ch; } .dk-need b { color: #fff; }
.dk-in { animation: dk-rise .6s cubic-bezier(.2,1.1,.3,1) both; }

.dk-bar { position: absolute; left: 50%; bottom: 18px; transform: translate(-50%, 20px); display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(10,10,40,.82); border: 1px solid rgba(255,255,255,.15); border-radius: 14px; opacity: 0; transition: opacity .25s, transform .25s; font-family: -apple-system, system-ui, sans-serif; z-index: 5; cursor: default; }
.dk-bar.on { opacity: 1; transform: translate(-50%, 0); }
.dk-bar > button { height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }
.dk-bar > button:hover { background: rgba(255,255,255,.16); } .dk-bar > button.on { background: #fbbf24; color: #14151c; border-color: #fbbf24; }
.dk-dots { display: flex; gap: 5px; padding: 0 6px; } .dk-dots button { width: 9px; height: 9px; padding: 0; border-radius: 50%; border: 0; background: rgba(255,255,255,.25); cursor: pointer; } .dk-dots button.on { background: #fbbf24; }
.dk-count { font-size: 12px; color: #c7cbf0; font-variant-numeric: tabular-nums; min-width: 118px; text-align: center; }

@keyframes dk-pop { from { transform: translate(-50%, 0) scale(.3); opacity: 0; } to { transform: translate(-50%, 0) scale(1); opacity: 1; } }
@keyframes dk-popc { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes dk-drop { from { transform: translate(-50%, -160%); } to { transform: translate(-50%, 0); } }
@keyframes dk-flip { from { transform: rotateX(-90deg); opacity: 0; } to { transform: rotateX(0); opacity: 1; } }
@keyframes dk-slidein { from { transform: translateX(30%); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes dk-stamp { 0% { transform: rotate(-14deg) scale(3); opacity: 0; } 70% { transform: rotate(-14deg) scale(.9); opacity: 1; } 100% { transform: rotate(-14deg) scale(1); } }
@keyframes dk-sticky { 0% { transform: translate(-50%, 0) rotate(-6deg) scale(.4); opacity: 0; } 14% { transform: translate(-50%, 0) rotate(-6deg) scale(1); opacity: 1; } 50% { transform: translate(-50%, 0) rotate(-3deg); opacity: 1; } 100% { transform: translate(-50%, 0) translate(18cqw, 40cqw) rotate(38deg); opacity: 0; } }
@keyframes dk-coin { 0% { left: var(--x0); top: var(--y0); transform: scale(1); opacity: 0; } 15% { opacity: 1; } 100% { left: var(--x1); top: var(--y1); transform: scale(.35); opacity: 0; } }
@keyframes dk-ring { 0% { transform: scale(.4); opacity: .95; } 100% { transform: scale(1.6); opacity: 0; } }
@keyframes dk-breathe { 50% { opacity: .45; transform: scale(1.08); } }
@keyframes dk-bob { from { transform: translate(-50%, 0); } to { transform: translate(-50%, -.35cqw); } }
@keyframes dk-outfade { 0% { opacity: 1; } 100% { opacity: 0; } }
@keyframes dk-outzoom { from { transform: translate(-50%, -50%) scale(1); filter: blur(0); } to { transform: translate(-50%, -50%) scale(1.07); filter: blur(10px); } }
@keyframes dk-rise { from { transform: translateY(26px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes dk-risec { from { transform: translate(-50%, 30px); opacity: 0; } to { transform: translate(-50%, 0); opacity: 1; } }
@keyframes dk-blink { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .dk-ring i, .dk-b { animation: none; } .dk-out { animation-duration: .2s; } }
`;
