"use client";
// Living-still effects drawn on a canvas over each story image: water spray and drips, steam, flickering lamps,
// dust in the light, drifting receipts, phone-screen light, and a film-grain layer. Coordinates are % of the frame.
import { useEffect, useRef } from "react";

export type FxSpec =
  | { kind: "spray"; x: number; y: number; angle: number; spread: number; speed: number; rate: number }
  | { kind: "drip"; x: number; y: number; to: number }
  | { kind: "dust"; x0: number; y0: number; x1: number; y1: number; n: number; color?: string }
  | { kind: "steam"; x: number; y: number }
  | { kind: "glow"; x: number; y: number; r: number; color: string; flicker?: number; alpha?: number }
  | { kind: "screen"; x: number; y: number; r: number }
  | { kind: "paper"; n: number };

// Positions use width units on both axes (x * W, y * W) so motion is the same speed in every direction.
type P = { x: number; y: number; vx: number; vy: number; life: number; age: number; size: number; ph: number; splash?: boolean };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function Fx({ specs }: { specs: FxSpec[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let W = 1, H = 1;
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1); W = Math.max(1, cv.clientWidth * dpr); H = Math.max(1, cv.clientHeight * dpr); cv.width = W; cv.height = H; };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(cv);
    const A = () => H / W;
    const newPaper = (first: boolean): P => {
      let x = rnd(0.04, 0.96); if (x > 0.3 && x < 0.7) x = x < 0.5 ? x - 0.26 : x + 0.26;
      return { x, y: first ? rnd(-0.1, 0.45) : -0.08, vx: 0, vy: rnd(0.022, 0.04), life: 0, age: rnd(0, 10), size: rnd(0.026, 0.038), ph: rnd(0, 6.28) };
    };
    const parts: P[][] = specs.map(() => []);
    const carry = specs.map(() => 0);
    specs.forEach((s, i) => {
      if (s.kind === "dust") for (let k = 0; k < s.n; k++) parts[i].push({ x: rnd(s.x0, s.x1) / 100, y: rnd(s.y0, s.y1) / 100, vx: rnd(-1, 1) * 0.004, vy: rnd(-1, 1) * 0.003 - 0.002, life: 0, age: 0, size: rnd(0.0008, 0.0024), ph: rnd(0, 6.28) });
      if (s.kind === "paper") for (let k = 0; k < s.n; k++) parts[i].push(newPaper(true));
      if (s.kind === "screen") parts[i].push({ x: 0.8, y: 0, vx: 0.8, vy: 0, life: 0, age: 0, size: 0, ph: 0 });
    });

    let last = performance.now(), raf = 0;
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const sec = t / 1000, a = A();
      ctx.clearRect(0, 0, W, H);
      specs.forEach((s, i) => {
        const ps = parts[i];
        ctx.globalCompositeOperation = "source-over";
        if (s.kind === "spray") {
          carry[i] += s.rate * dt;
          while (carry[i] >= 1) {
            carry[i] -= 1;
            const ang = ((s.angle + rnd(-s.spread, s.spread)) * Math.PI) / 180, v = s.speed * rnd(0.55, 1.15);
            ps.push({ x: s.x / 100 + rnd(-0.003, 0.003), y: (s.y / 100) * a, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: rnd(0.35, 0.8), age: 0, size: rnd(0.0011, 0.003), ph: 0 });
          }
          if (ps.length > 700) ps.splice(0, ps.length - 700);
          ctx.lineCap = "round";
          for (let k = ps.length - 1; k >= 0; k--) {
            const p = ps[k]; p.age += dt;
            if (p.age > p.life) { ps.splice(k, 1); continue; }
            p.vy += 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
            const al = 0.8 * (1 - p.age / p.life);
            ctx.strokeStyle = `rgba(225,240,255,${al})`; ctx.lineWidth = p.size * W;
            ctx.beginPath(); ctx.moveTo(p.x * W, p.y * W); ctx.lineTo((p.x - p.vx * 0.022) * W, (p.y - p.vy * 0.022) * W); ctx.stroke();
          }
        } else if (s.kind === "drip") {
          carry[i] += dt * 3.2;
          while (carry[i] >= 1) { carry[i] -= 1; ps.push({ x: s.x / 100 + rnd(-0.004, 0.004), y: (s.y / 100) * a, vx: 0, vy: 0.03, life: 9, age: 0, size: rnd(0.0018, 0.003), ph: 0 }); }
          for (let k = ps.length - 1; k >= 0; k--) {
            const p = ps[k]; p.age += dt;
            if (p.splash) {
              if (p.age > 0.35) { ps.splice(k, 1); continue; }
              const r = 0.004 + p.age * 0.03;
              ctx.strokeStyle = `rgba(230,242,255,${0.6 * (1 - p.age / 0.35)})`; ctx.lineWidth = 0.0012 * W;
              ctx.beginPath(); ctx.ellipse(p.x * W, p.y * W, r * W, r * 0.35 * W, 0, 0, Math.PI * 2); ctx.stroke();
              continue;
            }
            p.vy += 1.6 * dt; p.y += p.vy * dt;
            if (p.y > (s.to / 100) * a) { p.splash = true; p.age = 0; continue; }
            ctx.fillStyle = "rgba(230,242,255,.85)";
            ctx.beginPath(); ctx.ellipse(p.x * W, p.y * W, p.size * W, p.size * 1.7 * W, 0, 0, Math.PI * 2); ctx.fill();
          }
        } else if (s.kind === "dust") {
          ctx.globalCompositeOperation = "lighter";
          const c = s.color ?? "255,232,190";
          for (const p of ps) {
            p.x += (p.vx + 0.003 * Math.sin(sec * 0.5 + p.ph)) * dt; p.y += p.vy * dt;
            if (p.x < s.x0 / 100) p.x = s.x1 / 100; if (p.x > s.x1 / 100) p.x = s.x0 / 100;
            if (p.y < s.y0 / 100) p.y = s.y1 / 100; if (p.y > s.y1 / 100) p.y = s.y0 / 100;
            const al = 0.12 + 0.38 * (0.5 + 0.5 * Math.sin(sec * 1.3 + p.ph));
            const px = p.x * W, py = p.y * H, r = p.size * W * 2.2;
            const g = ctx.createRadialGradient(px, py, 0, px, py, r);
            g.addColorStop(0, `rgba(${c},${al})`); g.addColorStop(1, `rgba(${c},0)`);
            ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
          }
        } else if (s.kind === "steam") {
          ctx.globalCompositeOperation = "screen";
          carry[i] += dt * 7;
          while (carry[i] >= 1) { carry[i] -= 1; ps.push({ x: s.x / 100 + rnd(-0.004, 0.004), y: (s.y / 100) * a, vx: 0, vy: -rnd(0.016, 0.028), life: rnd(1.8, 2.8), age: 0, size: rnd(0.005, 0.009), ph: rnd(0, 6.28) }); }
          for (let k = ps.length - 1; k >= 0; k--) {
            const p = ps[k]; p.age += dt;
            if (p.age > p.life) { ps.splice(k, 1); continue; }
            p.y += p.vy * dt; p.x += Math.sin(sec * 1.6 + p.ph) * 0.007 * dt; p.size += dt * 0.011;
            const al = 0.17 * Math.sin((Math.PI * p.age) / p.life);
            const px = p.x * W, py = p.y * W, r = p.size * W;
            const g = ctx.createRadialGradient(px, py, 0, px, py, r);
            g.addColorStop(0, `rgba(255,255,255,${al})`); g.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
          }
        } else if (s.kind === "glow" || s.kind === "screen") {
          ctx.globalCompositeOperation = "screen";
          let al: number, c: string;
          if (s.kind === "glow") {
            const f = s.flicker ?? 0.1;
            const fl = 1 - f * (0.5 + 0.5 * Math.sin(sec * 9.1 + i)) * (0.5 + 0.5 * Math.sin(sec * 14.3 + i * 2)) - (Math.sin(sec * 0.7 + i * 3) > 0.985 ? f * 1.6 : 0);
            al = (s.alpha ?? 0.32) * fl; c = s.color;
          } else {
            const st = ps[0]; st.age -= dt;
            if (st.age < 0) { st.vx = rnd(0.5, 1); st.age = rnd(0.3, 1.1); }
            st.x += (st.vx - st.x) * Math.min(1, dt * 8);
            al = 0.34 * st.x; c = "130,175,255";
          }
          const px = (s.x / 100) * W, py = (s.y / 100) * H, r = s.r * W;
          const g = ctx.createRadialGradient(px, py, 0, px, py, r);
          g.addColorStop(0, `rgba(${c},${al})`); g.addColorStop(0.45, `rgba(${c},${al * 0.35})`); g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
        } else if (s.kind === "paper") {
          for (let k = 0; k < ps.length; k++) {
            const p = ps[k]; p.age += dt;
            p.y += p.vy * dt; p.x += Math.cos(p.age * 1.1 + p.ph) * 0.03 * dt;
            if (p.y > a + 0.1) { ps[k] = newPaper(false); continue; }
            const w = p.size * W, h = p.size * 1.7 * W;
            ctx.save();
            ctx.translate(p.x * W, p.y * W);
            ctx.rotate(0.55 * Math.sin(p.age * 0.9 + p.ph));
            ctx.scale(0.3 + 0.7 * Math.abs(Math.cos(p.age * 1.3 + p.ph)), 1);
            ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.08, w, h);
            ctx.fillStyle = "rgba(250,247,238,.95)"; ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.fillStyle = "rgba(60,60,70,.22)";
            for (let l = 1; l < 7; l++) ctx.fillRect(-w * 0.36, -h / 2 + (h * l) / 8, w * (l % 3 === 0 ? 0.45 : 0.72), Math.max(1, h * 0.018));
            ctx.restore();
          }
        }
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [specs]);
  return <canvas ref={ref} className="dk-fx" aria-hidden="true" />;
}

// Moving film grain: a few pre-made noise frames cycled at 16 fps, blended over the picture.
export function Grain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext("2d");
    if (!cv || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const w = 240, h = 135; cv.width = w; cv.height = h;
    const frames = Array.from({ length: 5 }, () => {
      const img = ctx.createImageData(w, h);
      for (let k = 0; k < img.data.length; k += 4) { const v = Math.random() * 255; img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255; }
      return img;
    });
    let n = 0;
    const id = window.setInterval(() => { ctx.putImageData(frames[n++ % frames.length], 0, 0); }, 1000 / 16);
    return () => window.clearInterval(id);
  }, []);
  return <canvas ref={ref} className="dk-grain" aria-hidden="true" />;
}
