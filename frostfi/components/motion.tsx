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

/** A headline that freezes in: each letter condenses from an icy blur into crisp white. */
export function FreezeText({ text, delay = 0, step = 28, className }: { text: string; delay?: number; step?: number; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.1);
  let n = 0;
  return (
    <span ref={ref} className={`freeze${seen ? ' in' : ''} ${className ?? ''}`} aria-label={text}>
      {text.split(' ').map((word, wi) => (
        <span key={wi} className="freeze-word" aria-hidden="true">
          {[...word].map((ch, ci) => (
            <span key={ci} style={{ transitionDelay: `${delay + n++ * step}ms` }}>{ch}</span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** A paragraph that frosts over as it scrolls past: each word sharpens out of an icy haze. */
export function FreezeWords({ text, className }: { text: string; className?: string }) {
  const [ref, p] = useScrollProgress<HTMLParagraphElement>('through');
  const words = text.split(' ');
  const lit = p * 1.3 * words.length;
  return (
    <p ref={ref} className={className}>
      {words.map((word, i) => {
        const k = Math.max(0, Math.min(1, lit - i + 1));
        return (
          <span key={i} style={{ opacity: 0.12 + k * 0.88, filter: k < 1 ? `blur(${(1 - k) * 6}px)` : undefined, color: k < 1 ? `rgba(159, 208, 255, ${0.6 + k * 0.4})` : undefined }}>
            {word}{' '}
          </span>
        );
      })}
    </p>
  );
}

/** Digits roll into place like an odometer the first time they come into view. */
export function Roll({ value, format }: { value: number | undefined; format: (v: number) => string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.3);
  if (value == null) return <span className="skeleton">$000.0K</span>;
  const chars = [...format(value)];
  return (
    <span ref={ref} className={`roll${seen ? ' in' : ''}`} aria-label={format(value)}>
      {chars.map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="roll-col" aria-hidden="true">
            <span style={{ transform: seen ? `translateY(-${Number(ch) * 10}%)` : 'translateY(0)', transitionDelay: `${i * 70}ms` }}>
              {'0123456789'.split('').map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        ) : (
          <span key={i} aria-hidden="true">{ch}</span>
        ),
      )}
    </span>
  );
}
