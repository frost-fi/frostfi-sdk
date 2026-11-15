'use client';

import { useEffect, useRef } from 'react';

interface Branch { x: number; y: number; a: number; len: number; done: number; depth: number; w: number; twig: number }

/** Frost creeping in from the edges, like ice on a window. Grows once when scrolled into view. */
export function FrostGrowth() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, frame = 0, started = false;
    let branches: Branch[] = [];

    const seed = () => {
      ctx.clearRect(0, 0, w, h);
      branches = [];
      const unit = Math.min(w, h);
      const add = (x: number, y: number, a: number, len: number) => branches.push({ x, y, a, len, done: 0, depth: 0, w: 1.5, twig: 0 });
      // Seeds along every edge, pointing inward, densest in the corners.
      const n = Math.round(w / 150);
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * w;
        const corner = Math.abs(i / n - 0.5) * 2;
        const len = unit * (0.05 + corner ** 3 * 0.24) * (0.6 + Math.random() * 0.6);
        add(x, 0, Math.PI / 2 + (Math.random() - 0.5) * 0.9, len);
        add(x, h, -Math.PI / 2 + (Math.random() - 0.5) * 0.9, len);
      }
      for (const [x, a] of [[0, 0], [w, Math.PI]] as const) {
        for (let i = 0; i <= 2; i++) add(x, (i / 2) * h, a + (Math.random() - 0.5) * 0.9, unit * (0.1 + Math.random() * 0.14));
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (still) for (let i = 0; i < 400; i++) grow();
    };

    const grow = () => {
      const next: Branch[] = [];
      ctx.lineCap = 'round';
      for (const b of branches) {
        const stepLen = Math.min(3.2, b.len - b.done);
        const nx = b.x + Math.cos(b.a) * stepLen, ny = b.y + Math.sin(b.a) * stepLen;
        ctx.strokeStyle = `rgba(${190 + b.depth * 12}, ${225 + b.depth * 6}, 255, ${0.42 - b.depth * 0.08})`;
        ctx.lineWidth = b.w;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        b.x = nx; b.y = ny; b.done += stepLen; b.twig += stepLen;
        // Side needles at sixty degrees, the way ice crystals branch.
        if (b.depth < 2 && b.twig > 16 + b.depth * 6 && b.len - b.done > 10) {
          b.twig = 0;
          const side = Math.random() < 0.5 ? 1 : -1;
          const len = (b.len - b.done) * (0.35 + Math.random() * 0.25);
          next.push({ x: b.x, y: b.y, a: b.a + side * (Math.PI / 3), len, done: 0, depth: b.depth + 1, w: b.w * 0.6, twig: 0 });
          if (Math.random() < 0.55) next.push({ x: b.x, y: b.y, a: b.a - side * (Math.PI / 3), len: len * 0.8, done: 0, depth: b.depth + 1, w: b.w * 0.6, twig: 0 });
        }
        if (b.done < b.len) next.push(b);
        else if (b.depth < 2) {
          for (const s of [-1, 1]) next.push({ x: b.x, y: b.y, a: b.a + s * (Math.PI / 3), len: b.len * 0.35, done: 0, depth: b.depth + 1, w: b.w * 0.55, twig: 0 });
        }
      }
      branches = next;
    };

    const loop = () => {
      for (let i = 0; i < 2; i++) grow();
      if (branches.length) frame = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !started && !still) {
        started = true;
        frame = requestAnimationFrame(loop);
      }
    }, { threshold: 0.25 });
    io.observe(canvas);
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      resize();
      if (started && !still) frame = requestAnimationFrame(loop);
    });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', WebkitMaskImage: 'radial-gradient(75% 70% at 50% 50%, transparent 35%, #000 85%)', maskImage: 'radial-gradient(75% 70% at 50% 50%, transparent 35%, #000 85%)' }} />;
}
