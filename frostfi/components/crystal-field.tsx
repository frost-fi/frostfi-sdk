'use client';

import { useEffect, useRef } from 'react';

export interface FieldReading { price: number; fee: number; heat: number; inRange: boolean }

/**
 * Concentrated liquidity, drawn as ice. Hexagons freeze into a depth curve around the price;
 * when the price moves they melt into vapour and re-freeze around the new price.
 * Fast moves heat the market and raise the fee, like a dynamic-fee pool.
 */
export function CrystalField({ onReading, base = 3.4127 }: { onReading?: (r: FieldReading) => void; base?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cb = useRef(onReading);
  cb.current = onReading;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, frame = 0, visible = true;
    let cols = 0, rows = 0, cw = 0, rh = 0;
    let ice = new Float32Array(0);
    const vapor: { x: number; y: number; vy: number; life: number; s: number }[] = [];
    let price = 0, target = 0, range = 0, heat = 0, pointer: number | null = null, t = Math.random() * 100, lastEmit = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cw = w < 700 ? 13 : 17;
      rh = cw * 0.866;
      cols = Math.ceil(w / cw) + 1;
      rows = Math.ceil((h * (w < 700 ? 0.3 : 0.34)) / rh);
      ice = new Float32Array(cols * rows);
      price = target = range = cols / 2;
    };

    const hex = (x: number, y: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
    };

    const step = (dt: number) => {
      t += 0.004 * dt;
      // The market wanders on its own; a cursor over the field drags the price.
      const drift = cols / 2 + Math.sin(t * 1.3) * cols * 0.16 + Math.sin(t * 3.7 + 1) * cols * 0.07 + Math.sin(t * 9.1) * cols * 0.02;
      target += ((pointer ?? drift) - target) * 0.05 * dt;
      const prev = price;
      price += (target - price) * 0.08 * dt;
      const speed = Math.abs(price - prev) / Math.max(0.5, dt);
      heat += (Math.min(1, speed * 1.4) - heat) * 0.03 * dt;
      // The LP range follows slowly, so a fast move can leave it behind.
      range += (price - range) * 0.012 * dt;
      const sigma = cols * (0.075 + heat * 0.05);

      for (let c = 0; c < cols; c++) {
        const d = (c - price) / sigma;
        const g = Math.exp(-d * d) * 0.92 + Math.exp(-(((c - price - sigma * 1.6) / (sigma * 1.4)) ** 2)) * 0.22 + 0.05;
        const height = g * rows * (0.92 + Math.sin(c * 1.9 + t * 4) * 0.05);
        for (let r = 0; r < rows; r++) {
          const i = c * rows + r;
          const want = r < height ? 1 : 0;
          const before = ice[i];
          // Freezing climbs slowly from the bottom; melting is quick.
          ice[i] += want ? Math.min(1 - before, 0.025 * dt * (1 - r / rows / 1.5)) : -Math.min(before, 0.08 * dt);
          if (before > 0.6 && ice[i] <= 0.6 && vapor.length < 260 && Math.random() < 0.5) {
            vapor.push({ x: c * cw + (r % 2) * cw * 0.5, y: h - r * rh - rh, vy: 0.3 + Math.random() * 0.6, life: 1, s: 1 + Math.random() * 2 });
          }
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const px = price * cw;
      const base0 = h - rh * 0.6;
      for (let c = 0; c < cols; c++) {
        const near = Math.max(0, 1 - Math.abs(c - price) / (cols * 0.12));
        for (let r = 0; r < rows; r++) {
          const f = ice[c * rows + r];
          if (f < 0.03) continue;
          const x = c * cw + (r % 2) * cw * 0.5;
          const y = base0 - r * rh;
          const top = r / rows;
          hex(x, y, cw * 0.5 * (0.55 + f * 0.4));
          const l = 52 + near * 30 + top * 10;
          ctx.fillStyle = `hsla(${212 - near * 8}, ${90 - near * 30}%, ${l}%, ${f * (0.16 + near * 0.55 + top * 0.12)})`;
          ctx.fill();
          if (near > 0.35 && f > 0.8) {
            ctx.strokeStyle = `rgba(220, 240, 255, ${0.35 * near})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
      // Vapour rising off melting ice.
      for (let i = vapor.length - 1; i >= 0; i--) {
        const v = vapor[i];
        v.y -= v.vy;
        v.x += Math.sin(v.y * 0.05) * 0.3;
        v.life -= 0.012;
        if (v.life <= 0) { vapor.splice(i, 1); continue; }
        ctx.fillStyle = `rgba(200, 230, 255, ${v.life * 0.5})`;
        ctx.fillRect(v.x, v.y, v.s, v.s);
      }
      // The LP's range: brackets that lag the price.
      const lo = (range - cols * 0.11) * cw, hi = (range + cols * 0.11) * cw;
      const out = px < lo || px > hi;
      ctx.fillStyle = out ? 'rgba(255, 181, 71, 0.05)' : 'rgba(41, 141, 255, 0.06)';
      ctx.fillRect(lo, h - rows * rh - 30, hi - lo, rows * rh + 30);
      ctx.fillStyle = out ? 'rgba(255, 181, 71, 0.7)' : 'rgba(143, 208, 255, 0.55)';
      ctx.fillRect(lo, h - rows * rh - 30, 1, rows * rh + 30);
      ctx.fillRect(hi, h - rows * rh - 30, 1, rows * rh + 30);
      // The price: a cold, bright line.
      const grad = ctx.createLinearGradient(0, h - rows * rh - 60, 0, h);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.3, 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, 'rgba(143,208,255,0.6)');
      ctx.fillStyle = grad;
      ctx.fillRect(px - 0.75, h - rows * rh - 60, 1.5, rows * rh + 60);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px, h - rows * rh - 60, 3, 0, Math.PI * 2);
      ctx.fill();
      return out;
    };

    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67);
      last = now;
      if (visible) {
        step(dt);
        const out = draw();
        if (now - lastEmit > 120 && cb.current) {
          lastEmit = now;
          cb.current({ price: base * (1 + (price - cols / 2) / cols / 4), fee: 0.0005 + heat * 0.0095, heat, inRange: !out });
        }
      }
      frame = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer = e.clientY > r.top && e.clientY < r.bottom ? (e.clientX - r.left) / cw : null;
    };
    const onLeave = () => (pointer = null);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    if (still) {
      for (let i = 0; i < 200; i++) step(1);
      draw();
    } else {
      frame = requestAnimationFrame(loop);
      window.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', onLeave);
    }
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [base]);

  return <canvas ref={ref} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />;
}
