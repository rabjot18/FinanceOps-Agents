"use client";
// The 3D world for the 40-second problem story. Blocky, toy-like characters (our own designs) and props built from
// boxes and cylinders. Every scene lives at its own spot along the x axis; the camera jumps between them under the
// slide wipe the Player draws. Everything is driven by `clock.current` (story seconds), so pause, restart and skip work.
import { Billboard } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

export type Clock = { current: number };
type Mood = "happy" | "shocked" | "worried" | "tired" | "deadpan" | "sad";
type Pose = {
  x: number; y?: number; z?: number; ry?: number; scale?: number; visible?: boolean;
  armL?: number; armR?: number; armLz?: number; armRz?: number; legL?: number; legR?: number;
  head?: number; headY?: number; lean?: number; shake?: number; mood?: Mood;
};
type Look = { skin: string; shirt: string; pants: string; cap?: string; hair?: string; hold?: "wrench" | "phone" | "mug" | "toolbox" | "none"; holdLeft?: "toolbox" | "none" };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const k = clamp01(v); return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; };
const backOut = (v: number) => { const k = clamp01(v); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const lerp = THREE.MathUtils.lerp;
const FONT = `-apple-system, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif`;

/* ───────── canvas textures (faces, signs, screens) ───────── */
function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d")!; draw(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function faceTex(skin: string, mood: Mood) {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = skin; x.fillRect(0, 0, 128, 128);
    x.fillStyle = "#1b1b22"; x.strokeStyle = "#1b1b22"; x.lineWidth = 7; x.lineCap = "round";
    if (mood === "shocked") {
      for (const ex of [40, 88]) { x.fillStyle = "#fff"; x.beginPath(); x.arc(ex, 52, 13, 0, Math.PI * 2); x.fill(); x.fillStyle = "#1b1b22"; x.beginPath(); x.arc(ex, 54, 6, 0, Math.PI * 2); x.fill(); }
      x.beginPath(); x.ellipse(64, 96, 11, 14, 0, 0, Math.PI * 2); x.fill();
    } else if (mood === "tired" || mood === "deadpan") {
      x.beginPath(); x.moveTo(28, 56); x.lineTo(52, 56); x.moveTo(76, 56); x.lineTo(100, 56); x.stroke();
      if (mood === "tired") { x.strokeStyle = "rgba(90,60,90,.45)"; x.lineWidth = 4; x.beginPath(); x.arc(40, 64, 10, 0.2, Math.PI - 0.2); x.arc(88, 64, 10, 0.2, Math.PI - 0.2); x.stroke(); x.strokeStyle = "#1b1b22"; x.lineWidth = 7; }
      x.beginPath(); x.moveTo(48, 96); x.lineTo(80, 96); x.stroke();
    } else {
      x.fillRect(32, 42, 14, 22); x.fillRect(82, 42, 14, 22);
      if (mood === "worried" || mood === "sad") {
        x.beginPath(); x.moveTo(26, 34); x.lineTo(50, 28); x.moveTo(102, 34); x.lineTo(78, 28); x.stroke();
        x.beginPath(); x.arc(64, 108, 20, Math.PI * 1.15, Math.PI * 1.85); x.stroke();
      } else {
        x.beginPath(); x.arc(64, 76, 26, Math.PI * 0.15, Math.PI * 0.85); x.stroke();
      }
    }
  });
}
function signTex(text: string, sub: string, bg: string, fg: string) {
  return canvasTex(512, 256, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
    x.fillStyle = fg; x.textAlign = "center"; x.font = `800 56px ${FONT}`; x.fillText(text, 256, 120);
    x.font = `600 34px ${FONT}`; x.fillText(sub, 256, 176);
  });
}

/* ───────── blocky character ───────── */
function Character({ look, clock, script }: { look: Look; clock: Clock; script: (t: number) => Pose }) {
  const faces = useMemo(() => {
    const m = {} as Record<Mood, THREE.Texture>;
    (["happy", "shocked", "worried", "tired", "deadpan", "sad"] as Mood[]).forEach((k) => (m[k] = faceTex(look.skin, k)));
    return m;
  }, [look.skin]);
  const headMat = useMemo(() => {
    const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.7 });
    const face = new THREE.MeshStandardMaterial({ map: faces.happy, roughness: 0.7 });
    return { skin, face, list: [skin, skin, skin, skin, face, skin] };
  }, [faces, look.skin]);
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null);
  const aL = useRef<THREE.Group>(null), aR = useRef<THREE.Group>(null), lL = useRef<THREE.Group>(null), lR = useRef<THREE.Group>(null);
  const mood = useRef<Mood>("happy");
  useFrame(() => {
    const p = script(clock.current);
    const r = root.current; if (!r) return;
    r.visible = p.visible !== false;
    const sh = p.shake ? Math.sin(clock.current * 70) * p.shake : 0;
    r.position.set(p.x + sh, p.y ?? 0, p.z ?? 0);
    r.rotation.y = p.ry ?? 0;
    r.scale.setScalar(Math.max(0.0001, p.scale ?? 1));
    if (body.current) body.current.rotation.x = p.lean ?? 0;
    if (head.current) { head.current.rotation.z = p.head ?? 0; head.current.rotation.y = p.headY ?? 0; }
    if (aL.current) { aL.current.rotation.x = p.armL ?? 0; aL.current.rotation.z = p.armLz ?? 0.08; }
    if (aR.current) { aR.current.rotation.x = p.armR ?? 0; aR.current.rotation.z = p.armRz ?? -0.08; }
    if (lL.current) lL.current.rotation.x = p.legL ?? 0;
    if (lR.current) lR.current.rotation.x = p.legR ?? 0;
    const m = p.mood ?? "happy";
    if (m !== mood.current) { mood.current = m; headMat.face.map = faces[m]; headMat.face.needsUpdate = true; }
  });
  const S = (c: string) => <meshStandardMaterial color={c} roughness={0.65} />;
  return (
    <group ref={root}>
      <group ref={body} position={[0, 0.95, 0]}>
        {/* legs (pivot at the hip) */}
        <group ref={lL} position={[-0.23, 0, 0]}><mesh position={[0, -0.47, 0]}><boxGeometry args={[0.42, 0.95, 0.44]} />{S(look.pants)}</mesh></group>
        <group ref={lR} position={[0.23, 0, 0]}><mesh position={[0, -0.47, 0]}><boxGeometry args={[0.42, 0.95, 0.44]} />{S(look.pants)}</mesh></group>
        {/* torso */}
        <mesh position={[0, 0.5, 0]}><boxGeometry args={[0.95, 1.0, 0.5]} />{S(look.shirt)}</mesh>
        {/* arms (pivot at the shoulder) */}
        <group ref={aL} position={[-0.64, 0.95, 0]}>
          <mesh position={[0, -0.45, 0]}><boxGeometry args={[0.32, 0.95, 0.36]} />{S(look.shirt)}</mesh>
          <mesh position={[0, -0.98, 0]}><boxGeometry args={[0.3, 0.16, 0.34]} />{S(look.skin)}</mesh>
          {look.holdLeft === "toolbox" && <group position={[0, -1.18, 0.05]}><mesh><boxGeometry args={[0.6, 0.36, 0.3]} />{S("#d63a32")}</mesh><mesh position={[0, 0.24, 0]}><boxGeometry args={[0.36, 0.08, 0.08]} />{S("#2b2b2b")}</mesh></group>}
        </group>
        <group ref={aR} position={[0.64, 0.95, 0]}>
          <mesh position={[0, -0.45, 0]}><boxGeometry args={[0.32, 0.95, 0.36]} />{S(look.shirt)}</mesh>
          <mesh position={[0, -0.98, 0]}><boxGeometry args={[0.3, 0.16, 0.34]} />{S(look.skin)}</mesh>
          {look.hold === "wrench" && <group position={[0, -1.25, 0.12]}><mesh><boxGeometry args={[0.1, 0.6, 0.1]} />{S("#9aa3ad")}</mesh><mesh position={[0, -0.32, 0]}><boxGeometry args={[0.28, 0.14, 0.1]} />{S("#9aa3ad")}</mesh></group>}
          {look.hold === "phone" && <mesh position={[0, -1.12, 0.16]}><boxGeometry args={[0.2, 0.36, 0.06]} />{S("#15161c")}</mesh>}
          {look.hold === "mug" && <mesh position={[0, -1.12, 0.14]}><cylinderGeometry args={[0.14, 0.12, 0.26, 16]} />{S("#f0efe9")}</mesh>}
        </group>
        {/* head (pivot at the neck) */}
        <group ref={head} position={[0, 1.0, 0]}>
          <mesh position={[0, 0.42, 0]} material={headMat.list}><boxGeometry args={[0.8, 0.8, 0.8]} /></mesh>
          {look.cap && <group position={[0, 0.86, 0]}><mesh><boxGeometry args={[0.84, 0.18, 0.84]} />{S(look.cap)}</mesh><mesh position={[0, -0.05, 0.5]}><boxGeometry args={[0.7, 0.06, 0.32]} />{S(look.cap)}</mesh></group>}
          {look.hair && <group><mesh position={[0, 0.86, -0.04]}><boxGeometry args={[0.86, 0.16, 0.86]} />{S(look.hair)}</mesh><mesh position={[0, 0.5, -0.44]}><boxGeometry args={[0.86, 0.7, 0.1]} />{S(look.hair)}</mesh></group>}
        </group>
      </group>
    </group>
  );
}

/* ───────── props ───────── */
const Box = ({ p, s, c, r }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: [number, number, number] }) => (
  <mesh position={p} rotation={r}><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.7} /></mesh>
);
function Van({ x, z = -3.2, sign, color = "#f4f5f7", flip = false }: { x: number; z?: number; sign: THREE.Texture; color?: string; flip?: boolean }) {
  return (
    <group position={[x, 0, z]} rotation={[0, flip ? Math.PI : 0, 0]}>
      <Box p={[0, 1.35, 0]} s={[4.2, 1.9, 1.9]} c={color} />
      <Box p={[2.55, 1.0, 0]} s={[1.0, 1.2, 1.8]} c={color} />
      <Box p={[2.75, 1.35, 0]} s={[0.62, 0.5, 1.82]} c="#7fb6d8" />
      <mesh position={[0, 1.4, 0.96]}><planeGeometry args={[3.8, 1.6]} /><meshStandardMaterial map={sign} roughness={0.6} /></mesh>
      {[-1.3, 1.3, 2.6].map((wx) => [0.95, -0.95].map((wz) => (
        <mesh key={`${wx}${wz}`} position={[wx, 0.38, wz]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.38, 0.38, 0.26, 18]} /><meshStandardMaterial color="#1d1f25" /></mesh>
      )))}
    </group>
  );
}
function House({ x, z, c, roof }: { x: number; z: number; c: string; roof: string }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 1.4, 0]} s={[3.2, 2.8, 2.6]} c={c} />
      <mesh position={[0, 3.25, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[2.5, 1.4, 4]} /><meshStandardMaterial color={roof} roughness={0.8} /></mesh>
      <Box p={[0, 0.7, 1.31]} s={[0.7, 1.4, 0.05]} c="#6b4a2f" />
      <Box p={[-0.95, 1.8, 1.31]} s={[0.7, 0.6, 0.05]} c="#bfe3ff" /><Box p={[0.95, 1.8, 1.31]} s={[0.7, 0.6, 0.05]} c="#bfe3ff" />
    </group>
  );
}
function Tree({ x, z }: { x: number; z: number }) {
  return <group position={[x, 0, z]}><Box p={[0, 0.8, 0]} s={[0.35, 1.6, 0.35]} c="#7a5533" /><Box p={[0, 2.1, 0]} s={[1.4, 1.3, 1.4]} c="#3fae5a" /><Box p={[0, 2.95, 0]} s={[0.9, 0.7, 0.9]} c="#52c26c" /></group>;
}

// Water spraying from the burst pipe: little blue blocks on arcs.
function Spray({ clock, at }: { clock: Clock; at: [number, number, number] }) {
  const N = 70;
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ ph: i / N, vx: 0.6 + ((i * 37) % 11) / 9, vy: 2.2 + ((i * 53) % 7) / 4, vz: 0.9 + ((i * 29) % 13) / 8 })), []);
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const t = clock.current, mesh = ref.current; if (!mesh) return;
    const on = t >= 7.3 && t < 15;
    mesh.visible = on;
    if (!on) return;
    seeds.forEach((s, i) => {
      const k = ((t * 1.3 + s.ph) % 1) * 0.9;
      m.position.set(at[0] - s.vx * k, at[1] + s.vy * k - 4.9 * k * k, at[2] + s.vz * k);
      m.scale.setScalar(0.08 + 0.05 * (1 - k));
      m.updateMatrix(); mesh.setMatrixAt(i, m.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[undefined, undefined, N]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#5ab8ff" transparent opacity={0.85} roughness={0.2} /></instancedMesh>;
}

// The phone on the counter: shakes and glows while it rings.
function CounterPhone({ clock, at }: { clock: Clock; at: [number, number, number] }) {
  const g = useRef<THREE.Group>(null), scr = useRef<THREE.MeshStandardMaterial>(null);
  const tex = useMemo(() => canvasTex(128, 256, (x) => {
    x.fillStyle = "#0e1220"; x.fillRect(0, 0, 128, 256);
    x.fillStyle = "#34d399"; x.beginPath(); x.arc(64, 150, 22, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#fff"; x.textAlign = "center"; x.font = `700 17px ${FONT}`; x.fillText("Unknown", 64, 80); x.fillText("caller", 64, 100);
  }), []);
  useFrame(() => {
    const t = clock.current, o = g.current; if (!o) return;
    const ringing = t >= 7.6 && t < 12 && (t - 7.6) % 1.4 < 0.9;
    o.rotation.z = ringing ? Math.sin(t * 60) * 0.12 : 0;
    o.position.y = at[1] + (ringing ? Math.abs(Math.sin(t * 30)) * 0.04 : 0);
    if (scr.current) scr.current.emissiveIntensity = t >= 7.6 && t < 12 ? 0.9 : 0.15;
  });
  return (
    <group ref={g} position={at} rotation={[-Math.PI / 2 + 0.25, 0, 0]}>
      <mesh><boxGeometry args={[0.36, 0.66, 0.05]} /><meshStandardMaterial color="#15161c" /></mesh>
      <mesh position={[0, 0, 0.03]}><planeGeometry args={[0.32, 0.6]} /><meshStandardMaterial ref={scr} map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.15} /></mesh>
    </group>
  );
}

// "$" signs floating away from the missed caller.
function Money({ clock, at }: { clock: Clock; at: [number, number, number] }) {
  const tex = useMemo(() => canvasTex(128, 128, (x) => { x.fillStyle = "#22c55e"; x.beginPath(); x.roundRect(8, 8, 112, 112, 26); x.fill(); x.fillStyle = "#fff"; x.font = `900 82px ${FONT}`; x.textAlign = "center"; x.fillText("$", 64, 94); }), []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const t = clock.current;
    refs.current.forEach((g, i) => {
      if (!g) return;
      const k = (t - 13.3 - i * 0.18) / 1.6;
      g.visible = k > 0 && k < 1;
      g.position.set(at[0] + (i - 2.5) * 0.45 + Math.sin(k * 6 + i) * 0.2, at[1] + k * 3.2, at[2]);
      g.scale.setScalar(0.55 * (1 - k * 0.4));
    });
  });
  return <>{Array.from({ length: 6 }, (_, i) => (
    <group key={i} ref={(g) => { refs.current[i] = g; }} visible={false}>
      <Billboard><mesh><planeGeometry args={[1, 1]} /><meshBasicMaterial map={tex} transparent toneMapped={false} /></mesh></Billboard>
    </group>
  ))}</>;
}

// A rival company's van zooming past.
function RivalVan({ clock, x0 }: { clock: Clock; x0: number }) {
  const g = useRef<THREE.Group>(null);
  const sign = useMemo(() => signTex("SPEEDY PLUMBING", "We answer!", "#ef4444", "#ffffff"), []);
  useFrame(() => { const t = clock.current; if (g.current) { const k = clamp01((t - 13.2) / 2); g.current.position.x = lerp(-16, 16, k); g.current.visible = t > 13.1 && t < 15.3; } });
  return <group ref={g} position={[0, 0, 0]}><group position={[x0, 0, 0]}><Van x={0} z={-4} sign={sign} color="#ef4444" /></group></group>;
}

// Wall clock at 11:47 pm, second hand ticking.
function WallClock({ clock, at }: { clock: Clock; at: [number, number, number] }) {
  const [c] = useState(() => { const el = document.createElement("canvas"); el.width = 256; el.height = 256; return el; });
  const [tex] = useState(() => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; });
  const last = useRef(-1);
  useFrame(() => {
    const step = Math.floor(clock.current * 2);
    if (step === last.current) return;
    last.current = step;
    const x = c.getContext("2d")!; x.clearRect(0, 0, 256, 256);
    x.fillStyle = "#f7f4ea"; x.beginPath(); x.arc(128, 128, 120, 0, Math.PI * 2); x.fill();
    x.strokeStyle = "#2b2b2b"; x.lineWidth = 10; x.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.fillStyle = "#2b2b2b"; x.fillRect(128 + Math.sin(a) * 96 - 4, 128 - Math.cos(a) * 96 - 4, 8, 8); }
    const hand = (a: number, len: number, w: number, col: string) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = "round"; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len); x.stroke(); };
    hand(((11 + 47 / 60) / 12) * Math.PI * 2, 56, 10, "#2b2b2b");
    hand((47 / 60) * Math.PI * 2, 84, 7, "#2b2b2b");
    hand((step / 2 / 60) * Math.PI * 2 * 4, 92, 3, "#e11d48");
    tex.needsUpdate = true;
  });
  return <mesh position={at}><circleGeometry args={[0.62, 40]} /><meshStandardMaterial map={tex} roughness={0.6} /></mesh>;
}

// The pile of paper receipts on the kitchen table. They jump when Sam flops onto them.
function Receipts({ clock, at }: { clock: Clock; at: [number, number, number] }) {
  const N = 46;
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => { let s = 7; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280); return Array.from({ length: N }, () => ({ x: (r() - 0.5) * 2.4, z: (r() - 0.5) * 1.0, y: r() * 0.55, ry: r() * Math.PI, rx: (r() - 0.5) * 0.4, w: 0.35 + r() * 0.25 })); }, []);
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const t = clock.current, mesh = ref.current; if (!mesh) return;
    const jump = t > 36.3 && t < 37.4 ? Math.sin(((t - 36.3) / 1.1) * Math.PI) : 0;
    seeds.forEach((s, i) => {
      m.position.set(at[0] + s.x, at[1] + s.y * (0.4 + 0.6 * ((i % 5) / 5)) + jump * (0.6 + (i % 4) * 0.25), at[2] + s.z);
      m.rotation.set(s.rx + jump * (i % 3), s.ry + jump * 2, jump * ((i % 2) - 0.5));
      m.scale.set(s.w, 0.015, s.w * 1.3);
      m.updateMatrix(); mesh.setMatrixAt(i, m.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[undefined, undefined, N]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#fbfaf5" roughness={0.9} /></instancedMesh>;
}

// "Invoice Alex?? $149" sticky note that slides off the table and drops behind the fridge.
function StickyNote({ clock, from, to }: { clock: Clock; from: [number, number, number]; to: [number, number, number] }) {
  const g = useRef<THREE.Group>(null);
  const tex = useMemo(() => canvasTex(256, 256, (x) => { x.fillStyle = "#fde047"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#3b3200"; x.font = `700 40px ${FONT}`; x.textAlign = "center"; x.fillText("Invoice", 128, 90); x.fillText("Alex??", 128, 140); x.fillText("$149", 128, 196); }), []);
  useFrame(() => {
    const t = clock.current, o = g.current; if (!o) return;
    const k1 = ease((t - 23.4) / 0.5), k2 = clamp01((t - 23.9) / 0.7);
    const edgeX = from[0] + 1.3;
    if (t < 23.9) o.position.set(lerp(from[0], edgeX, k1), from[1], from[2]);
    else o.position.set(lerp(edgeX, to[0], k2), from[1] + (to[1] - from[1]) * k2 * k2, lerp(from[2], to[2], k2));
    o.rotation.set(-Math.PI / 2 + (t > 23.9 ? k2 * 1.2 : 0), 0, t > 23.9 ? k2 * 2.5 : 0.1);
    o.visible = t < 24.7 || t > 36;
  });
  return <group ref={g}><mesh><planeGeometry args={[0.5, 0.5]} /><meshStandardMaterial map={tex} side={THREE.DoubleSide} roughness={0.8} /></mesh></group>;
}

/* ───────── scenes, camera and lighting ───────── */
export const SCENES = [
  { from: 0, to: 7, pos: [0, 2.6, 10.5], pos2: [0, 2.3, 8.8], look: [0, 1.7, 0], mood: "day" },
  { from: 7, to: 12, pos: [31.6, 2.6, 6.4], pos2: [31.3, 2.3, 5.6], look: [30.7, 1.15, -0.4], mood: "day" },
  { from: 12, to: 15, pos: [60.6, 2.3, 7.6], pos2: [60.4, 2.2, 6.8], look: [60, 1.7, -1.2], mood: "day" },
  { from: 15, to: 19, pos: [90, 2.9, 8.8], pos2: [90, 2.7, 8.0], look: [90, 1.7, -0.6], mood: "basement" },
  { from: 19, to: 25, pos: [120.5, 3.1, 6.8], pos2: [120.3, 2.9, 6.0], look: [120, 1.45, -0.6], mood: "night" },
  { from: 25, to: 31, pos: [152.2, 2.2, 8.6], pos2: [152.0, 2.1, 7.8], look: [152.2, 1.55, 0], mood: "office" },
  { from: 31, to: 36, pos: [180, 2.5, 6.4], pos2: [180, 2.4, 5.6], look: [180, 1.95, 0], mood: "dim" },
  { from: 36, to: 40, pos: [120.2, 2.25, 6.2], pos2: [120.1, 2.15, 5.5], look: [120, 1.75, -0.8], mood: "night" },
] as const;
const SKY: Record<string, string> = { day: "#9ed8ff", basement: "#2a2f3b", night: "#0f1428", office: "#e9e4d8", dim: "#1b2033" };

function Director({ clock }: { clock: Clock }) {
  const { camera, scene } = useThree();
  const amb = useRef<THREE.AmbientLight>(null), sun = useRef<THREE.DirectionalLight>(null), lamp = useRef<THREE.PointLight>(null);
  const look = useMemo(() => new THREE.Vector3(), []);
  const bg = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const t = Math.max(0, Math.min(39.99, clock.current));
    const s = SCENES.find((x) => t >= x.from && t < x.to) ?? SCENES[0];
    const k = ease((t - s.from) / (s.to - s.from));
    camera.position.set(lerp(s.pos[0], s.pos2[0], k), lerp(s.pos[1], s.pos2[1], k), lerp(s.pos[2], s.pos2[2], k));
    look.set(s.look[0], s.look[1], s.look[2]);
    camera.lookAt(look);
    bg.set(SKY[s.mood]);
    scene.background = bg;
    const night = s.mood === "night", dim = s.mood === "dim" || s.mood === "basement";
    if (amb.current) amb.current.intensity = night ? 0.28 : dim ? 0.45 : 0.85;
    if (sun.current) sun.current.intensity = night ? 0.15 : dim ? 0.6 : 1.7;
    if (lamp.current) lamp.current.intensity = night ? 26 : 0;
  });
  return (
    <>
      <ambientLight ref={amb} intensity={0.85} />
      <directionalLight ref={sun} position={[6, 10, 8]} intensity={1.7} />
      <pointLight ref={lamp} position={[120, 3.4, 0.2]} color="#ffcf8a" intensity={0} distance={9} />
      <hemisphereLight args={["#ffffff", "#5b6b7c", 0.35]} />
    </>
  );
}

/* ───────── the world ───────── */
export default function World({ clock }: { clock: Clock }) {
  const t0 = (a: number, b: number, t: number) => clamp01((t - a) / (b - a));
  const vanSign = useMemo(() => signTex("MAPLE COMFORT", "Heating & Plumbing", "#ffffff", "#1d4ed8"), []);
  const wave = (t: number, f = 9) => 2.55 + Math.sin(t * f) * 0.4; // right arm up and out to the side

  const sam: Look = { skin: "#f2c9a0", shirt: "#d9443c", pants: "#2f4a8a", cap: "#1d4ed8" };
  const samPhone: Look = { ...sam, hold: "phone" };
  const samMug: Look = { ...sam, hold: "mug" };
  const samTools: Look = { ...sam, holdLeft: "toolbox" };
  const marco: Look = { skin: "#c98b5b", shirt: "#f59e0b", pants: "#374151", hair: "#2a1d14" };
  const leah: Look = { skin: "#e8b98f", shirt: "#16a34a", pants: "#374151", hair: "#6b3f1f", hold: "wrench" };
  const caller: Look = { skin: "#a86f48", shirt: "#7c3aed", pants: "#1f2937", hair: "#1b1b1b", hold: "phone" };

  return (
    <>
      <Director clock={clock} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[90, 0, 0]}><planeGeometry args={[260, 60]} /><meshStandardMaterial color="#5cbf6a" roughness={1} /></mesh>

      {/* 1 · street: "Hi! I'm Sam" (0–7s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -3.2]}><planeGeometry args={[40, 3.6]} /><meshStandardMaterial color="#5b6170" /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0.4]}><planeGeometry args={[40, 3]} /><meshStandardMaterial color="#cfd3d8" /></mesh>
        <Van x={-5.8} sign={vanSign} />
        <House x={-8} z={-8} c="#fbbf24" roof="#b45309" /><House x={7} z={-8} c="#93c5fd" roof="#1e40af" /><Tree x={-5} z={-5.5} /><Tree x={5} z={-5.8} />
        <mesh position={[9, 9, -20]}><sphereGeometry args={[1.6, 24, 24]} /><meshBasicMaterial color="#ffe16b" /></mesh>
        <Character look={sam} clock={clock} script={(t) => {
          const drop = t0(0, 0.55, t);
          return { x: 0, y: (1 - backOut(drop)) * 6, z: 0.6, mood: "happy", armR: 0, armRz: t > 0.6 && t < 4 ? wave(t) : -0.08, armL: 0, armLz: t >= 4 && t < 5.6 ? -1.3 : 0.08 };
        }} />
        <Character look={marco} clock={clock} script={(t) => ({ x: -2.3, z: 0.9, ry: 0.35, scale: backOut(t0(4.2, 4.6, t)), visible: t > 4.2, mood: "happy", armRz: t > 4.6 ? wave(t, 8) : -0.08 })} />
        <Character look={leah} clock={clock} script={(t) => ({ x: 2.3, z: 0.9, ry: -0.35, scale: backOut(t0(4.5, 4.9, t)), visible: t > 4.5, mood: "happy", armR: t > 4.9 ? -1.6 + Math.sin(t * 7) * 0.35 : 0 })} />
      </group>

      {/* 2 · burst pipe, phone ringing (7–12s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[30, 0.01, 0]}><planeGeometry args={[14, 10]} /><meshStandardMaterial color="#c79a6b" /></mesh>
        <Box p={[30, 3, -2.2]} s={[14, 6, 0.3]} c="#f1ece2" />
        <Box p={[30.6, 0.95, -1.4]} s={[4.2, 1.9, 1.3]} c="#ffffff" />
        <Box p={[30.6, 1.93, -1.35]} s={[4.4, 0.12, 1.45]} c="#94a3b8" />
        <Box p={[29.9, 0.85, -0.74]} s={[1.4, 1.4, 0.04]} c="#2a2f3a" />
        <mesh position={[29.9, 0.95, -0.9]}><cylinderGeometry args={[0.09, 0.09, 1.6, 12]} /><meshStandardMaterial color="#b8c0c8" metalness={0.6} roughness={0.3} /></mesh>
        <mesh position={[29.9, 0.62, -0.84]}><sphereGeometry args={[0.16, 12, 12]} /><meshStandardMaterial color="#b8c0c8" metalness={0.6} roughness={0.3} /></mesh>
        <Spray clock={clock} at={[29.9, 0.62, -0.8]} />
        <CounterPhone clock={clock} at={[32.2, 2.02, -1.05]} />
        <Box p={[34.5, 2.6, -2.0]} s={[1.6, 1.2, 0.05]} c="#bfe3ff" />
        <Character look={sam} clock={clock} script={(t) => {
          const ring = t >= 7.6 && t < 12;
          return { x: 30.25, y: -0.45, z: 0.35, ry: -0.45, legL: -1.35, legR: -1.35, armL: -1.35, armR: -1.35, armLz: 0.25, armRz: -0.05, lean: 0.15, mood: ring ? "shocked" : "worried", headY: ring ? Math.sin(t * 3) * 0.35 + 0.35 : 0 };
        }} />
      </group>

      {/* 3 · the caller gives up; a rival van zooms past with the money (12–15s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[60, 0.01, -4]}><planeGeometry args={[40, 3.6]} /><meshStandardMaterial color="#5b6170" /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[60, 0.012, -0.8]}><planeGeometry args={[40, 3]} /><meshStandardMaterial color="#cfd3d8" /></mesh>
        <House x={53} z={-9} c="#fca5a5" roof="#7f1d1d" /><House x={67} z={-9} c="#a7f3d0" roof="#065f46" /><Tree x={63} z={-6.5} />
        <RivalVan clock={clock} x0={60} />
        <Money clock={clock} at={[60, 2.6, -0.2]} />
        <Character look={caller} clock={clock} script={(t) => ({ x: 60, z: -0.4, ry: 0.25, mood: t > 12.7 ? "sad" : "worried", armR: t < 13.2 ? -0.35 : -0.3, armRz: t < 13.2 ? 2.45 : -0.08, head: t > 12.7 ? 0.12 : 0 })} />
      </group>

      {/* 4 · busy montage: missed calls pile up (15–19s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[90, 0.01, 0]}><planeGeometry args={[16, 10]} /><meshStandardMaterial color="#8a8f99" /></mesh>
        <Box p={[90, 3, -2.6]} s={[16, 6, 0.3]} c="#6b7280" />
        <Box p={[87.2, 1.5, -1.6]} s={[1.8, 3, 1.4]} c="#9ca3af" />
        <Box p={[87.2, 2.2, -0.88]} s={[1.2, 0.5, 0.05]} c="#374151" />
        {/* ladder */}
        <group position={[88.6, 0, -0.6]}>
          <Box p={[-0.35, 1.4, 0]} s={[0.1, 2.8, 0.1]} c="#e5b13b" /><Box p={[0.35, 1.4, 0]} s={[0.1, 2.8, 0.1]} c="#e5b13b" />
          {[0.5, 1.0, 1.5, 2.0, 2.5].map((y) => <Box key={y} p={[0, y, 0]} s={[0.7, 0.07, 0.08]} c="#e5b13b" />)}
        </group>
        {/* crawlspace */}
        <Box p={[93.4, 0.45, -1.0]} s={[3, 0.9, 2.2]} c="#4b5563" />
        <Character look={marco} clock={clock} script={(t) => ({ x: 88.6, y: 1.55, z: -0.25, ry: Math.PI * 0.75, mood: "worried", armR: -2.4 + Math.sin(t * 14) * 0.4, armL: -2.0 })} />
        <Character look={leah} clock={clock} script={(t) => ({ x: 93.0, y: 0.25, z: 0.8, ry: Math.PI / 2, lean: -Math.PI / 2 + 0.02, mood: "worried", legL: Math.sin(t * 6) * 0.2, legR: -Math.sin(t * 6) * 0.2 })} />
        <Character look={samTools} clock={clock} script={(t) => {
          const buzzes = [15.5, 16.4, 17.1, 17.6, 18.0, 18.3];
          const b = buzzes.some((x) => t >= x && t < x + 0.3);
          return { x: 90.6, z: 1.2, mood: t > 16 ? "worried" : "deadpan", shake: b ? 0.05 : 0, armR: t > 16.2 ? -0.5 : 0, headY: t > 16.2 ? -0.3 : 0 };
        }} />
      </group>

      {/* 5 + 8 · 11:47 pm, buried in receipts; later Sam flops onto the pile (19–25s, 36–40s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[120, 0.01, 0]}><planeGeometry args={[14, 10]} /><meshStandardMaterial color="#5b4636" /></mesh>
        <Box p={[120, 3, -2.2]} s={[14, 6, 0.3]} c="#3b4363" />
        <Box p={[117.2, 2.8, -2.03]} s={[1.8, 1.3, 0.05]} c="#0b1030" />
        <mesh position={[117.6, 3.2, -2.0]}><circleGeometry args={[0.2, 20]} /><meshBasicMaterial color="#f8f4d8" /></mesh>
        <WallClock clock={clock} at={[121.6, 3.3, -2.02]} />
        <Box p={[124.4, 1.6, -1.5]} s={[1.5, 3.2, 1.3]} c="#e5e7eb" />
        <Box p={[124.4, 1.6, -0.84]} s={[0.06, 1.0, 0.04]} c="#9ca3af" />
        {/* table + chair + lamp */}
        <Box p={[120, 1.0, -0.6]} s={[3.2, 0.12, 1.6]} c="#a0714f" />
        {[[-1.45, -0.7], [1.45, -0.7], [-1.45, 0.6], [1.45, 0.6]].map(([dx, dz]) => <Box key={`${dx}${dz}`} p={[120 + dx, 0.5, -0.6 + dz * 0.95]} s={[0.12, 1.0, 0.12]} c="#7a5236" />)}
        <Box p={[120, 0.5, -1.75]} s={[1.0, 0.12, 0.9]} c="#7a5236" />
        <mesh position={[120, 3.6, -0.5]}><coneGeometry args={[0.45, 0.4, 20, 1, true]} /><meshStandardMaterial color="#fbbf24" side={THREE.DoubleSide} emissive="#fbbf24" emissiveIntensity={0.6} /></mesh>
        <Receipts clock={clock} at={[120, 1.08, -0.5]} />
        <mesh position={[119.0, 1.22, -0.2]}><cylinderGeometry args={[0.14, 0.12, 0.26, 16]} /><meshStandardMaterial color="#f0efe9" /></mesh>
        <StickyNote clock={clock} from={[121.0, 1.1, -0.15]} to={[124.0, 0.04, -2.0]} />
        <Character look={samMug} clock={clock} script={(t) => {
          const flop = t >= 36.25;
          const lean = !flop ? 0 : t < 37.0 ? lerp(0, 1.05, ease((t - 36.25) / 0.25)) : lerp(1.05, 0.25, ease((t - 37.0) / 0.5));
          const sip = !flop && Math.sin(t * 1.6) > 0.6;
          return { x: 120, y: 0.45, z: -1.7, legL: -1.5, legR: -1.5, lean, mood: flop ? "deadpan" : "tired", armR: flop ? -1.4 : sip ? -2.2 : -1.2, armL: -1.1, head: flop ? 0 : Math.sin(t * 0.8) * 0.06 };
        }} />
      </group>

      {/* 6 · the chasing call, overdue (25–31s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[150, 0.01, 0]}><planeGeometry args={[14, 10]} /><meshStandardMaterial color="#cbb89a" /></mesh>
        <Box p={[150, 3, -2.2]} s={[14, 6, 0.3]} c="#f4efe3" />
        <Box p={[148.2, 2.6, -2.03]} s={[2.2, 1.4, 0.05]} c="#c08a54" />
        {[[147.6, 2.9, "#fde047"], [148.5, 2.4, "#fca5a5"], [148.9, 3.0, "#93c5fd"]].map(([x, y, c]) => <Box key={String(c)} p={[x as number, y as number, -2.0]} s={[0.45, 0.45, 0.02]} c={c as string} r={[0, 0, 0.12]} />)}
        <Character look={samPhone} clock={clock} script={(t) => ({ x: 150.2, z: 0.4, ry: 0.25, mood: t > 30 ? "deadpan" : "tired", armR: -0.35, armRz: 2.45, head: t > 29.4 ? -0.15 : 0, headY: t > 30.1 ? 0.25 : 0 })} />
      </group>

      {/* 7 · payroll Friday, balance low (31–36s) */}
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[180, 0.01, 0]}><planeGeometry args={[14, 10]} /><meshStandardMaterial color="#2c3147" /></mesh>
        <Box p={[180, 3, -2.4]} s={[14, 6, 0.3]} c="#262b40" />
        <Character look={samPhone} clock={clock} script={(t) => ({ x: 180, z: 0.8, mood: "worried", armR: -1.5, head: Math.sin(t * 1.2) * 0.05, headY: 0 })} />
        <Character look={marco} clock={clock} script={(t) => ({ x: 179.05, y: lerp(-1.3, 0, ease((t - 31.8) / 0.6)), z: -0.4, ry: 0.4, mood: "worried", head: 0.18 })} />
        <Character look={{ ...leah, hold: "none" }} clock={clock} script={(t) => ({ x: 180.95, y: lerp(-1.3, 0, ease((t - 32.3) / 0.6)), z: -0.4, ry: -0.4, mood: "worried", head: -0.18 })} />
      </group>
    </>
  );
}
