"use client";
// The hero's 3D scene: one call, all the way to paid. A real-feeling phone you can grab and turn; its screen shows the
// call as it happens, a booking card lifts off it, the invoice slides out beside it and the PAID stamp lands.
// Everything is built from primitives (no downloaded models), lit like a desk at night, and driven by `stage`.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, PresentationControls, RoundedBox } from "@react-three/drei";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type Stage = "idle" | "ringing" | "answering" | "booked" | "invoiced" | "paid";
export type Story = {
  business: string; caller: string; number: string; ask: string; reply: string;
  booking: string; service: string; invoice: string; amount: string;
};

const ORDER: Stage[] = ["idle", "ringing", "answering", "booked", "invoiced", "paid"];
const at = (s: Stage, from: Stage) => ORDER.indexOf(s) >= ORDER.indexOf(from);
const damp = THREE.MathUtils.damp;

/* ───────── the phone's screen: painted onto a texture every frame, so it is part of the 3D phone ───────── */
const W = 512, H = 1088;
const FONT = `-apple-system, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif`;
function rr(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) { x.beginPath(); x.roundRect(X, Y, w, h, r); }
function wrap(x: CanvasRenderingContext2D, text: string, X: number, Y: number, maxW: number, lh: number, align: CanvasTextAlign = "center"): number {
  x.textAlign = align;
  const words = text.split(" "); let line = ""; let y = Y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > maxW && line) { x.fillText(line, X, y); line = w; y += lh; } else line = test;
  }
  if (line) x.fillText(line, X, y);
  return y;
}
function bubble(x: CanvasRenderingContext2D, text: string, right: boolean, Y: number): number {
  x.font = `500 25px ${FONT}`;
  const maxW = 330, lh = 34, pad = 22;
  const lines: string[] = []; let line = "";
  for (const w of text.split(" ")) { const t = line ? `${line} ${w}` : w; if (x.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  const bw = Math.min(maxW, Math.max(...lines.map((l) => x.measureText(l).width))) + pad * 2, bh = lines.length * lh + pad * 1.4;
  const X = right ? W - 40 - bw : 40;
  x.fillStyle = right ? "#4f46e5" : "#232838"; rr(x, X, Y, bw, bh, 26); x.fill();
  x.fillStyle = "#eef0f7"; x.textAlign = "left";
  lines.forEach((l, i) => x.fillText(l, X + pad, Y + pad + 18 + i * lh));
  return Y + bh;
}
function check(x: CanvasRenderingContext2D, cx: number, cy: number, ok: boolean, k: number) {
  x.fillStyle = ok ? "rgba(52,211,153,.18)" : "rgba(139,147,255,.18)";
  x.beginPath(); x.arc(cx, cy, 62 * k, 0, Math.PI * 2); x.fill();
  x.strokeStyle = ok ? "#6ee7b7" : "#b9beff"; x.lineWidth = 9; x.lineCap = "round"; x.lineJoin = "round";
  x.beginPath(); x.moveTo(cx - 26 * k, cy + 2 * k); x.lineTo(cx - 6 * k, cy + 22 * k); x.lineTo(cx + 28 * k, cy - 20 * k); x.stroke();
}
function paintScreen(x: CanvasRenderingContext2D, stage: Stage, story: Story, t: number, since: number) {
  const k = Math.min(1, since / 0.45); // entrance 0→1
  const e = 1 - Math.pow(1 - k, 3);
  x.clearRect(0, 0, W, H);
  x.save(); rr(x, 0, 0, W, H, 60); x.clip();
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1b1f2e"); g.addColorStop(0.55, "#0d1018"); g.addColorStop(1, "#0a0c12");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // status bar + island
  x.fillStyle = "#eef0f7"; x.font = `600 26px ${FONT}`; x.textAlign = "left"; x.fillText("9:41", 44, 62);
  x.textAlign = "right"; x.fillText("5G", W - 44, 62);
  x.fillStyle = "#000"; rr(x, W / 2 - 80, 30, 160, 44, 22); x.fill();
  x.globalAlpha = e; x.translate(0, (1 - e) * 24);
  const dim = "#9aa1b8", ink = "#eef0f7";
  if (stage === "idle") {
    x.fillStyle = dim; x.font = `500 26px ${FONT}`; x.textAlign = "center"; x.fillText(story.business, W / 2, 440);
    x.fillStyle = ink; x.font = `600 46px ${FONT}`; wrap(x, "FinanceOps is answering", W / 2, 506, 400, 54);
    x.fillStyle = "#34d399"; x.beginPath(); x.arc(W / 2 - 150, 598, 7, 0, Math.PI * 2); x.fill();
    x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.textAlign = "left"; x.fillText("Maya is on the line for you", W / 2 - 132, 607);
  } else if (stage === "ringing") {
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.7 + i / 3) % 1;
      x.strokeStyle = `rgba(139,147,255,${(1 - p) * 0.8})`; x.lineWidth = 4;
      x.beginPath(); x.arc(W / 2, 400, 56 + p * 120, 0, Math.PI * 2); x.stroke();
    }
    x.fillStyle = "#8b93ff"; x.beginPath(); x.arc(W / 2, 400, 50, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#0b0d14"; x.font = `700 44px ${FONT}`; x.textAlign = "center"; x.fillText("☎", W / 2, 416);
    x.fillStyle = dim; x.font = `500 26px ${FONT}`; x.fillText("Incoming call", W / 2, 610);
    x.fillStyle = ink; x.font = `600 48px ${FONT}`; x.fillText(story.number, W / 2, 674);
    x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.fillText("Maya is picking up…", W / 2, 730);
  } else if (stage === "answering") {
    x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.textAlign = "left"; x.fillText("Maya · on the call", 44, 150);
    x.textAlign = "right"; x.fillText(`0:${String(10 + Math.floor(since)).padStart(2, "0")}`, W - 44, 150);
    for (let i = 0; i < 24; i++) {
      const h = 14 + Math.abs(Math.sin(t * 6 + i * 0.7) * Math.sin(t * 2.3 + i * 1.3)) * 86;
      x.fillStyle = i % 4 === 2 ? "#fbbf24" : "#8b93ff";
      rr(x, 44 + i * 18.4, 250 - h / 2, 10, h, 5); x.fill();
    }
    const y1 = bubble(x, story.ask, false, 330);
    if (since > 0.7) { x.globalAlpha = Math.min(1, (since - 0.7) / 0.4) * e; bubble(x, story.reply, true, y1 + 22); }
  } else if (stage === "booked") {
    check(x, W / 2, 400, false, 0.6 + 0.4 * e);
    x.fillStyle = ink; x.font = `600 50px ${FONT}`; x.textAlign = "center"; x.fillText("Booked", W / 2, 540);
    x.fillStyle = dim; x.font = `500 26px ${FONT}`; const y = wrap(x, story.booking, W / 2, 600, 400, 36);
    x.fillText(`${story.caller} · summary sent to you`, W / 2, y + 52);
  } else if (stage === "invoiced") {
    x.fillStyle = dim; x.font = `500 26px ${FONT}`; x.textAlign = "center"; x.fillText("Job done · invoice sent", W / 2, 430);
    x.fillStyle = ink; x.font = `600 84px ${FONT}`; x.fillText(story.amount, W / 2, 530);
    x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.fillText(`Pay link on its way to ${story.caller.split(" ")[0]}`, W / 2, 600);
  } else {
    check(x, W / 2, 380, true, 0.6 + 0.4 * e);
    x.fillStyle = ink; x.font = `600 50px ${FONT}`; x.textAlign = "center"; x.fillText("Paid in full", W / 2, 520);
    x.font = `600 70px ${FONT}`; x.fillText(story.amount, W / 2, 606);
    x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.fillText(`Matched to ${story.invoice} · case closed`, W / 2, 664);
  }
  x.restore();
  x.globalAlpha = 1;
}

const PW = 600, PH = 788;
function paintInvoice(x: CanvasRenderingContext2D, story: Story, stamp: number) {
  x.clearRect(0, 0, PW, PH);
  x.fillStyle = "#f6f4ee"; x.fillRect(0, 0, PW, PH);
  const ink = "#1a1c22", dim = "#6b6f7a";
  x.fillStyle = ink; x.font = `700 30px ${FONT}`; x.textAlign = "left"; x.fillText(story.business, 48, 86);
  x.fillStyle = dim; x.font = `500 26px ${FONT}`; x.textAlign = "right"; x.fillText(story.invoice, PW - 48, 86);
  x.fillStyle = ink; x.fillRect(48, 112, PW - 96, 3);
  x.fillStyle = dim; x.font = `500 25px ${FONT}`; x.textAlign = "left"; x.fillText(`Billed to ${story.caller}`, 48, 168);
  x.fillStyle = ink; x.font = `500 30px ${FONT}`; x.fillText(story.service, 48, 252);
  x.textAlign = "right"; x.fillText(story.amount, PW - 48, 252);
  x.strokeStyle = "#c9c6bc"; x.setLineDash([8, 8]); x.lineWidth = 2; x.beginPath(); x.moveTo(48, 282); x.lineTo(PW - 48, 282); x.stroke(); x.setLineDash([]);
  x.font = `700 34px ${FONT}`; x.textAlign = "left"; x.fillText("Total due", 48, 346);
  x.textAlign = "right"; x.fillText(story.amount, PW - 48, 346);
  x.fillStyle = "#8a8d95"; x.font = `500 22px ${FONT}`; x.textAlign = "left"; x.fillText("Pay online with the link in your email", 48, PH - 52);
  if (stamp > 0) {
    const k = stamp < 0.6 ? 2.4 - (stamp / 0.6) * 1.5 : 0.9 + ((stamp - 0.6) / 0.4) * 0.1; // big → slight overshoot → settle
    x.save(); x.translate(PW * 0.62, 520); x.rotate(-0.24); x.scale(k, k);
    x.globalAlpha = Math.min(1, stamp * 1.8) * 0.9;
    x.strokeStyle = "#0f9d6c"; x.lineWidth = 9; rr(x, -130, -52, 260, 104, 16); x.stroke();
    x.fillStyle = "#0f9d6c"; x.font = `800 72px ${FONT}`; x.textAlign = "center"; x.fillText("PAID", 0, 26);
    x.restore(); x.globalAlpha = 1;
  }
}

const CW = 520, CH = 250;
function paintCard(x: CanvasRenderingContext2D, story: Story) {
  x.clearRect(0, 0, CW, CH);
  rr(x, 4, 4, CW - 8, CH - 8, 30); x.fillStyle = "#171a24"; x.fill();
  x.strokeStyle = "rgba(255,255,255,.12)"; x.lineWidth = 2; x.stroke();
  x.fillStyle = "#34d399"; x.font = `600 24px ${FONT}`; x.textAlign = "left"; x.fillText("Booking", 36, 58);
  x.fillStyle = "#eef0f7"; x.font = `600 32px ${FONT}`; const y = wrap(x, story.booking, 36, 108, CW - 72, 40, "left");
  x.fillStyle = "#9aa1b8"; x.font = `500 23px ${FONT}`; x.textAlign = "left"; x.fillText(`${story.caller} · ${story.number}`, 36, y + 50);
}

/* ───────── the 3D objects ───────── */
function Phone({ stage, story, still }: { stage: Stage; story: Story; still: boolean }) {
  const g = useRef<THREE.Group>(null);
  const [canvas] = useState(() => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; });
  const [tex] = useState(() => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  const changed = useRef({ stage, at: 0 });
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame((s, dt) => {
    const p = g.current;
    if (!p) return;
    const t = s.clock.elapsedTime;
    if (changed.current.stage !== stage) changed.current = { stage, at: t };
    const ctx = canvas.getContext("2d");
    if (ctx) { paintScreen(ctx, stage, story, still ? 0 : t, still ? 9 : t - changed.current.at); tex.needsUpdate = true; }
    const buzz = stage === "ringing" && !still ? Math.sin(t * 46) * 0.035 : 0;
    p.rotation.z = damp(p.rotation.z, buzz, 30, dt);
    p.position.y = damp(p.position.y, still ? 0 : Math.sin(t * 0.9) * 0.06, 4, dt);
    p.position.x = damp(p.position.x, at(stage, "invoiced") ? -0.55 : 0, 3, dt);
  });
  return (
    <group ref={g}>
      <RoundedBox args={[1.72, 3.5, 0.2]} radius={0.24} smoothness={8}>
        <meshPhysicalMaterial color="#14161d" metalness={0.55} roughness={0.32} clearcoat={1} clearcoatRoughness={0.25} />
      </RoundedBox>
      {/* side buttons */}
      <mesh position={[0.875, 0.75, 0]}><boxGeometry args={[0.03, 0.42, 0.08]} /><meshStandardMaterial color="#20232c" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[-0.875, 0.9, 0]}><boxGeometry args={[0.03, 0.26, 0.08]} /><meshStandardMaterial color="#20232c" metalness={0.7} roughness={0.3} /></mesh>
      {/* the lit screen, then a faint glass reflection over it */}
      <mesh position={[0, 0, 0.102]}><planeGeometry args={[1.6, 3.4]} /><meshBasicMaterial map={tex} transparent toneMapped={false} /></mesh>
      <mesh position={[0, 0, 0.104]}><planeGeometry args={[1.6, 3.4]} /><meshPhysicalMaterial transparent opacity={0.06} roughness={0.05} metalness={0} clearcoat={1} color="#ffffff" /></mesh>
    </group>
  );
}

// Three thin rings ripple out from the phone while it rings.
function Ripples({ on }: { on: boolean }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    rings.current.forEach((m, i) => {
      if (!m) return;
      const k = ((t * 0.85 + i / 3) % 1);
      m.scale.setScalar(1 + k * 1.6);
      (m.material as THREE.MeshBasicMaterial).opacity = on ? (1 - k) * 0.35 : 0;
    });
  });
  return (
    <group position={[0, 0, -0.05]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { rings.current[i] = m; }}>
          <torusGeometry args={[1.95, 0.008, 8, 120]} />
          <meshBasicMaterial color="#8b93ff" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

// A sheet of paper that slides out from behind the phone: the invoice. The PAID stamp thuds onto it at the end.
function Invoice({ stage, story, still }: { stage: Stage; story: Story; still: boolean }) {
  const g = useRef<THREE.Group>(null);
  const geo = useRef<THREE.PlaneGeometry>(null);
  const [canvas] = useState(() => { const c = document.createElement("canvas"); c.width = PW; c.height = PH; return c; });
  const [tex] = useState(() => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  const paidAt = useRef<number | null>(null);
  const last = useRef("");
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => {
    // a gentle curl along the sheet, so it reads as paper, not a card
    const p = geo.current;
    if (!p) return;
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.pow(pos.getX(i) / 0.8, 2) * 0.06 - Math.pow((pos.getY(i) + 1.05) / 2.1, 3) * 0.05);
    pos.needsUpdate = true;
    p.computeVertexNormals();
  }, []);
  useFrame((s, dt) => {
    const o = g.current;
    if (!o) return;
    const t = s.clock.elapsedTime;
    if (stage === "paid") { if (paidAt.current === null) paidAt.current = t; } else paidAt.current = null;
    const stamp = stage !== "paid" ? 0 : still ? 1 : Math.min(1, (t - (paidAt.current ?? t)) / 0.55);
    const key = `${story.invoice}|${stamp.toFixed(2)}`;
    if (key !== last.current) { const ctx = canvas.getContext("2d"); if (ctx) { paintInvoice(ctx, story, stamp); tex.needsUpdate = true; } last.current = key; }
    const out = at(stage, "invoiced");
    const k = still ? 100 : 3.2;
    o.position.x = damp(o.position.x, out ? 1.25 : 0.1, k, dt);
    o.position.y = damp(o.position.y, out ? -0.25 : -0.1, k, dt);
    o.position.z = damp(o.position.z, out ? 0.55 : -0.25, k, dt);
    o.rotation.y = damp(o.rotation.y, out ? -0.32 : 0, k, dt);
    o.rotation.z = damp(o.rotation.z, out ? -0.06 : 0, k, dt);
    o.scale.setScalar(damp(o.scale.x, out ? 1 : 0.7, k, dt));
  });
  return (
    <group ref={g} position={[0.1, -0.1, -0.25]} scale={0.7}>
      <mesh>
        <planeGeometry ref={geo} args={[1.6, 2.1, 24, 24]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.42} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

// The booking card lifts off the phone and floats at the front left.
function BookingCard({ stage, story, still }: { stage: Stage; story: Story; still: boolean }) {
  const g = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const [canvas] = useState(() => { const c = document.createElement("canvas"); c.width = CW; c.height = CH; return c; });
  const [tex] = useState(() => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => { const ctx = canvas.getContext("2d"); if (ctx) { paintCard(ctx, story); tex.needsUpdate = true; } }, [canvas, tex, story]);
  const show = at(stage, "booked");
  useFrame((s, dt) => {
    const o = g.current;
    if (!o) return;
    const k = still ? 100 : 3.5;
    o.position.x = damp(o.position.x, show ? -1.6 : -0.2, k, dt);
    o.position.y = damp(o.position.y, show ? 1.25 + (still ? 0 : Math.sin(s.clock.elapsedTime * 1.1) * 0.05) : 0.4, k, dt);
    o.position.z = damp(o.position.z, show ? 0.95 : -0.1, k, dt);
    o.rotation.y = damp(o.rotation.y, show ? 0.3 : 0, k, dt);
    o.scale.setScalar(damp(o.scale.x, show ? 1 : 0.6, k, dt));
    if (mat.current) mat.current.opacity = damp(mat.current.opacity, show ? 1 : 0, k * 1.4, dt);
  });
  return (
    <group ref={g} position={[-0.2, 0.4, -0.1]} scale={0.6}>
      <mesh><planeGeometry args={[1.9, 0.913]} /><meshBasicMaterial ref={mat} map={tex} transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
    </group>
  );
}

function Rig({ stage, story, still }: { stage: Stage; story: Story; still: boolean }) {
  // On narrow screens the whole set shrinks a little so the card and the invoice stay in frame.
  const { size } = useThree();
  const fit = size.width < 520 ? 0.66 : size.width < 700 ? 0.8 : 1;
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[3, 5, 6]} intensity={1.7} />
      <spotLight position={[-4, 3, -3]} angle={0.6} penumbra={1} intensity={28} color="#8b93ff" />
      <pointLight position={[4, -2, 3]} intensity={4} color="#fbbf24" distance={8} />
      <PresentationControls global snap cursor rotation={[0.04, -0.32, 0]} polar={[-0.25, 0.25]} azimuth={[-0.6, 0.6]}>
        <group position={[0.15 * fit, 0.05, 0]} scale={fit}>
          <Phone stage={stage} story={story} still={still} />
          <Ripples on={stage === "ringing" && !still} />
          <Invoice stage={stage} story={story} still={still} />
          <BookingCard stage={stage} story={story} still={still} />
        </group>
      </PresentationControls>
      <ContactShadows position={[0, -2.15, 0]} opacity={0.55} scale={9} blur={2.6} far={4} color="#000000" />
    </>
  );
}

export default function Scene3D({ stage, story, still = false }: { stage: Stage; story: Story; still?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="absolute inset-0" role="img" aria-label="A 3D phone showing one call going from ringing to booked, invoiced and paid">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0.1, 7.6], fov: 34 }} gl={{ antialias: true, alpha: true }} frameloop={visible ? "always" : "never"}>
        <Rig stage={stage} story={story} still={still} />
      </Canvas>
    </div>
  );
}
