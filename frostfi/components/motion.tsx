'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

/** True once the element has scrolled into view. */
export function useInView<T extends Element>(threshold = 0.2): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold, seen]);
  return [ref, seen];
}

/**
 * How far the element has travelled through the viewport, 0 to 1.
 * `sticky` measures a tall wrapper whose child is pinned: 0 when it pins, 1 when it lets go.
 */
export function useScrollProgress<T extends HTMLElement>(mode: 'through' | 'sticky' | 'enter' = 'through'): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      let v: number;
      if (mode === 'sticky') v = -r.top / Math.max(1, r.height - vh);
      else if (mode === 'enter') v = (vh - r.top) / (vh * 0.9);
      else v = (vh * 0.85 - r.top) / (r.height + vh * 0.1);
      setP(Math.max(0, Math.min(1, v)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [mode]);
  return [ref, p];
}

/** Fades and lifts its children in the first time they scroll into view. */
export function Reveal({ children, delay = 0, className = '', style }: { children: ReactNode; delay?: number; className?: string; style?: CSSProperties }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className={`reveal${seen ? ' in' : ''} ${className}`} style={{ ...style, transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/** A headline whose words rise out of a mask one after another. */
export function SplitWords({ text, delay = 0, step = 70, className }: { text: string; delay?: number; step?: number; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.1);
  return (
    <span ref={ref} className={`split${seen ? ' in' : ''} ${className ?? ''}`} aria-label={text}>
      {text.split(' ').map((word, i) => (
        <span key={i} className="split-mask" aria-hidden="true">
          <span style={{ transitionDelay: `${delay + i * step}ms` }}>{word}</span>
        </span>
      ))}
    </span>
  );
}

/** A paragraph that lights up word by word as it scrolls past. */
export function ScrollWords({ text, className }: { text: string; className?: string }) {
  const [ref, p] = useScrollProgress<HTMLParagraphElement>('through');
  const words = text.split(' ');
  const lit = p * 1.25 * words.length;
  return (
    <p ref={ref} className={className}>
      {words.map((word, i) => (
        <span key={i} style={{ opacity: Math.max(0.16, Math.min(1, lit - i + 1)) }}>
          {word}{' '}
        </span>
      ))}
    </p>
  );
}

/** Counts up to `value` once in view. */
export function CountUp({ value, format, duration = 1600 }: { value: number | undefined; format: (v: number) => string; duration?: number }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.3);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!seen || value == null) return;
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      setShown(value * (1 - (1 - k) ** 4));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seen, value, duration]);
  return (
    <span ref={ref} className={value == null ? 'skeleton' : undefined}>
      {value == null ? '$000.0K' : format(shown)}
    </span>
  );
}
