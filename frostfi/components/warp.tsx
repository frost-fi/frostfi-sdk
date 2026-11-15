'use client';

import { useEffect, useRef } from 'react';

const COLORS = ['#2a8bff', '#4f9fff', '#1a5fd0', '#9fd0ff', '#d8ecff', '#ffffff', '#0f3a86'];

interface Shard { x: number; y: number; z: number; pz: number; w: number; c: string }

/**
 * Ice shards streaking out of a dark core, drawn on a 2D canvas.
 * Speeds up with scroll, leans toward the cursor, and pauses offscreen.
 */
export function Warp({ density = 1, speed = 1, className }: { density?: number; speed?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, frame = 0, visible = true;
    let boost = 0;
    let lastScroll = window.scrollY;
    const aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 };
    const count = Math.round(520 * density);
    const shards: Shard[] = [];

    const spawn = (s: Partial<Shard> = {}, far = true): Shard => {
      // Keep the core clear: shards start on a ring, never at the centre.
      const a = Math.random() * Math.PI * 2;
      const r = 0.18 + Math.random() ** 0.7 * 1.4;
      const z = far ? 0.6 + Math.random() * 0.4 : Math.random();
      return Object.assign(s, { x: Math.cos(a) * r, y: Math.sin(a) * r, z, pz: z, w: 0.6 + Math.random() * 2.6, c: COLORS[(Math.random() * COLORS.length) | 0] }) as Shard;
    };
    for (let i = 0; i < count; i++) shards.push(spawn({}, false));

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      lean.x += (aim.x - lean.x) * 0.04;
      lean.y += (aim.y - lean.y) * 0.04;
      boost *= 0.94;
      const cx = w / 2 + lean.x * w * 0.06;
      const cy = h / 2 + lean.y * h * 0.06;
      const scale = Math.max(w, h) * 0.55;
      const v = (0.0022 + boost) * speed * dt;
      ctx.lineCap = 'butt';
      for (const s of shards) {
        s.pz = s.z;
        s.z -= v * (0.6 + s.w * 0.25);
        if (s.z <= 0.02) { spawn(s); continue; }
        const k = 1 / s.z, pk = 1 / (s.pz + v * 6);
        const x = cx + s.x * k * scale * 0.18, y = cy + s.y * k * scale * 0.18;
        const px = cx + s.x * pk * scale * 0.18, py = cy + s.y * pk * scale * 0.18;
        if (x < -80 || x > w + 80 || y < -80 || y > h + 80) { spawn(s); continue; }
        const near = 1 - s.z;
        ctx.globalAlpha = Math.min(1, near * near * 1.6);
        ctx.strokeStyle = s.c;
        ctx.lineWidth = s.w * (0.4 + near * near * 9);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(3, (t - last) / 16.67);
      last = t;
      if (visible) draw(dt);
      frame = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      aim.x = (e.clientX / window.innerWidth) * 2 - 1;
      aim.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const onScroll = () => {
      const d = Math.abs(window.scrollY - lastScroll);
      lastScroll = window.scrollY;
      boost = Math.min(0.03, boost + d * 0.00004);
    };
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    if (still) {
      for (let i = 0; i < 40; i++) draw(1);
    } else {
      // Open with a burst, then settle to cruising speed.
      boost = 0.028;
      frame = requestAnimationFrame(loop);
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, [density, speed]);

  return <canvas ref={ref} className={className} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />;
}
