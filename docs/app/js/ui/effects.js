// Celebrations: a small burst at a step's check, confetti over a finished task's card,
// a bigger fall for "Day complete". One canvas over the app, idle (nothing drawn, no frames)
// when nothing is flying. Colours: green family for steps, mixed bright for tasks; no red.
import { html, useEffect, useRef } from "./h.js";
import { app } from "../app.js";
import { StepRing, plural } from "./common.js";

const GREENS = ["#6ccb5f", "#3fae3a", "#9be08f", "#2bb3a3"];
const MIX = ["#4f8ff7", "#2bb3a3", "#5cb85c", "#e0b028", "#f0883e", "#a371f7", "#e86bb0", "#6ccb5f"];

export function Effects() {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current, ctx = canvas.getContext("2d");
    let parts = [], raf = 0, last = 0;
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);
    const size = () => { canvas.width = innerWidth * dpr(); canvas.height = innerHeight * dpr(); };
    size();
    window.addEventListener("resize", size);
    const frame = (t) => {
      const dt = Math.min(0.033, last ? (t - last) / 1000 : 0.016);
      last = t;
      const k = dpr();
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts = parts.filter((p) => (p.life -= dt) > 0 && p.y < innerHeight + 40);
      for (const p of parts) {
        p.vy += p.g * dt; p.vx *= 1 - 1.2 * dt; p.vy *= 1 - 0.6 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 0.4);
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        if (p.shape === 0) ctx.fillRect(-p.s, -p.s / 2.5, p.s * 2, p.s / 1.25);
        else { ctx.beginPath(); ctx.arc(0, 0, p.s / 1.6, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(frame);
      else { raf = 0; last = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    };
    const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const add = (n, f) => { for (let i = 0; i < n; i++) parts.push(f(i)); go(); };
    app.fx = {
      pop(r) {
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        add(14, () => {
          const a = Math.random() * Math.PI * 2, v = 90 + Math.random() * 120;
          return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, g: 260, rot: 0, vr: 0, s: 2.5 + Math.random() * 2,
            c: GREENS[(Math.random() * GREENS.length) | 0], life: 0.55 + Math.random() * 0.25, shape: 1 };
        });
      },
      confetti(rect, big) {
        const r = rect || { x: 0, y: innerHeight * 0.35, w: innerWidth, h: 120 };
        add(big ? 90 : 55, () => ({
          x: r.x + Math.random() * r.w, y: r.y + r.h * (0.3 + Math.random() * 0.4),
          vx: (Math.random() - 0.5) * 380, vy: -180 - Math.random() * 320, g: 620, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
          s: 3 + Math.random() * 3.5, c: MIX[(Math.random() * MIX.length) | 0], life: 1.4 + Math.random() * 0.8, shape: Math.random() < 0.7 ? 0 : 1,
        }));
      },
      dayConfetti() {
        add(180, () => ({
          x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.5,
          vx: (Math.random() - 0.5) * 120, vy: 60 + Math.random() * 120, g: 160, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
          s: 3 + Math.random() * 4, c: MIX[(Math.random() * MIX.length) | 0], life: 4 + Math.random() * 1.5, shape: Math.random() < 0.7 ? 0 : 1,
        }));
      },
    };
    return () => { window.removeEventListener("resize", size); cancelAnimationFrame(raf); app.fx = null; };
  }, []);
  return html`<canvas class="fx" ref=${ref} aria-hidden="true"></canvas>`;
}

/** Once a day, when the last thing in My Day is done. */
export function DayComplete({ tasks, steps, onClose }) {
  return html`<div class="overlay" role="dialog" aria-label="Day complete" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="box">
      <div class="halo" style="margin:0 auto"><${StepRing} total=${3} done=${3} size=${64} width=${7} /></div>
      <h2>Day complete</h2>
      <p>${plural(tasks, "task")} and ${plural(steps, "step")} today. Nice work.</p>
      <div class="actions">
        <button type="button" class="btn" onClick=${() => { onClose(); app.go("upcoming"); }}>Plan tomorrow</button>
        <button type="button" class="btn primary" onClick=${onClose}>Close</button>
      </div>
    </div>
  </div>`;
}
