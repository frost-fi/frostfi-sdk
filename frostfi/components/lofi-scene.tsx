'use client';

import { useEffect, useRef, useState } from 'react';
import { LofiRadio } from '@/lib/lofi';
import { Pause, Play } from './icons';
import { Snow } from './snow';

// Fixed star positions, so the server and the browser draw the same sky.
const STARS = Array.from({ length: 46 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.6789;
  const round = (v: number) => Math.round(v * 100) / 100;
  return { x: round((a - Math.floor(a)) * 100), y: round((b - Math.floor(b)) * 52), s: i % 7 === 0 ? 2 : 1, d: round((i % 9) * 0.6) };
});

function Yeti({ grooving }: { grooving: boolean }) {
  return (
    <svg className={`yeti${grooving ? ' yeti-groove' : ''}`} viewBox="0 0 220 220" aria-hidden="true">
      {/* body */}
      <g className="yeti-body">
        <path
          d="M40 214c-6-30-2-62 12-86 8-14 6-30 14-42 12-18 34-28 56-26 24 2 44 16 52 38 4 12 2 24 8 36 14 26 14 56 6 80z"
          fill="#e9f3fb"
        />
        {/* belly */}
        <ellipse cx="110" cy="168" rx="40" ry="34" fill="#d7e6f2" />
        {/* arm holding mug */}
        <path d="M60 150c10 14 26 22 44 22" stroke="#dce9f4" strokeWidth="20" strokeLinecap="round" fill="none" />
        <g className="yeti-mug">
          <rect x="96" y="154" width="26" height="24" rx="5" fill="#ffb46e" />
          <path d="M122 160c8 0 8 12 0 12" stroke="#ffb46e" strokeWidth="4" fill="none" />
          <path className="steam s1" d="M104 148c-4-6 4-10 0-16" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <path className="steam s2" d="M114 146c-4-6 4-10 0-16" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </g>
      </g>
      {/* head */}
      <g className="yeti-head">
        <path d="M66 86c-4-30 18-54 46-54s50 24 46 54c-2 20-22 32-46 32s-44-12-46-32z" fill="#f3f9fe" />
        <path d="M84 40l-6-10 12 6M112 32l2-12 6 12M138 40l8-8-2 12" stroke="#f3f9fe" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {/* face */}
        <path d="M84 82c0-14 12-22 28-22s28 8 28 22-12 26-28 26-28-12-28-26z" fill="#9fb4c8" />
        {/* closed eyes */}
        <path d="M96 80c3 3 7 3 10 0M118 80c3 3 7 3 10 0" stroke="#24364d" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M106 94c4 3 8 3 12 0" stroke="#24364d" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <ellipse cx="92" cy="92" rx="5" ry="3" fill="#ff9fb0" opacity="0.5" />
        <ellipse cx="132" cy="92" rx="5" ry="3" fill="#ff9fb0" opacity="0.5" />
        {/* headphones */}
        <path d="M62 82c0-38 22-58 50-58s50 20 50 58" stroke="#28334d" strokeWidth="7" fill="none" strokeLinecap="round" />
        <rect x="52" y="70" width="20" height="32" rx="9" fill="#62cdff" />
        <rect x="152" y="70" width="20" height="32" rx="9" fill="#62cdff" />
        <rect x="56" y="76" width="8" height="20" rx="4" fill="#a6e8ff" />
        <rect x="160" y="76" width="8" height="20" rx="4" fill="#a6e8ff" />
      </g>
      {/* music notes, while playing */}
      <g className="yeti-notes" fill="#ffd59e">
        <path d="M184 52v-18l12-3v16" stroke="#ffd59e" strokeWidth="2.4" fill="none" />
        <circle cx="181" cy="53" r="4" />
        <circle cx="193" cy="48" r="4" />
      </g>
    </svg>
  );
}

export function LofiScene() {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="lofi" aria-hidden={false}>
      <div className="lofi-sky" aria-hidden="true">
        {STARS.map((s, i) => (
          <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s` }} />
        ))}
        <div className="moon" />
      </div>
      <svg className="lofi-land" viewBox="0 0 1600 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <linearGradient id="far" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2a2f5a" />
            <stop offset="1" stopColor="#1a1d3a" />
          </linearGradient>
          <linearGradient id="mid" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1c2346" />
            <stop offset="1" stopColor="#121733" />
          </linearGradient>
          <linearGradient id="near" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#dfeaf7" />
            <stop offset="1" stopColor="#9fb2cf" />
          </linearGradient>
          <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#ffb46e" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffb46e" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M0 300l120-90 90 50 140-140 110 100 80-50 150 130 120-80 140 110 160-150 130 120 110-60 130 90v410H0z" fill="url(#far)" />
        <path d="M0 380l160-70 130 60 170-90 150 80 120-40 200 90 160-70 180 70 170-60 160 50v330H0z" fill="url(#mid)" />
        {/* pines */}
        {[90, 140, 230, 1290, 1340, 1420, 1500].map((x, i) => (
          <path key={x} d={`M${x} ${420 - (i % 3) * 14}l26 60h-12l20 44H${x - 46}l20-44h-12z`} fill="#0d1229" />
        ))}
        {/* cabin */}
        <g transform="translate(1010 392)">
          <circle cx="40" cy="40" r="90" fill="url(#glow)" />
          <path d="M-8 34l48-40 48 40z" fill="#0d1229" />
          <path d="M-12 36l52-44 52 44" stroke="#dfeaf7" strokeWidth="6" fill="none" strokeLinejoin="round" />
          <rect x="2" y="32" width="76" height="52" fill="#141a36" />
          <rect x="16" y="46" width="20" height="18" rx="2" fill="#ffc98a" className="window" />
          <rect x="46" y="46" width="20" height="18" rx="2" fill="#ffc98a" className="window" />
          <rect x="58" y="-10" width="10" height="26" fill="#141a36" />
          <g className="smoke" fill="#c7d3ea">
            <circle cx="63" cy="-18" r="6" />
            <circle cx="70" cy="-34" r="8" />
            <circle cx="64" cy="-54" r="10" />
          </g>
        </g>
        <path d="M0 450c180-40 360-30 520-10s330 40 520 20 380-50 560-30v100H0z" fill="url(#near)" />
      </svg>
      <Snow density={0.9} wind={0.15} />
      <div className="lofi-yeti">
        <Yeti grooving={playing} />
      </div>
      <Radio onChange={setPlaying} />
    </div>
  );
}

function Radio({ onChange }: { onChange: (playing: boolean) => void }) {
  const radio = useRef<LofiRadio | null>(null);
  const bars = useRef<HTMLSpanElement[]>([]);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.6);

  useEffect(() => () => radio.current?.dispose(), []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const data = new Uint8Array(32);
    const draw = () => {
      const analyser = radio.current?.analyser;
      if (analyser) {
        analyser.getByteFrequencyData(data);
        bars.current.forEach((el, i) => {
          const v = data[2 + i * 3] / 255;
          if (el) el.style.transform = `scaleY(${0.15 + v * 0.95})`;
        });
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      bars.current.forEach((el) => el && (el.style.transform = 'scaleY(0.15)'));
    };
  }, [playing]);

  const toggle = async () => {
    radio.current ??= new LofiRadio();
    if (playing) radio.current.stop();
    else await radio.current.start();
    setPlaying(!playing);
    onChange(!playing);
  };

  return (
    <div className="radio">
      <button className="radio-play" onClick={toggle} aria-label={playing ? 'Pause YetiFM' : 'Play YetiFM'}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div className="radio-meta">
        <b>YetiFM</b>
        <span>{playing ? 'snowfall beats · live' : 'snowfall beats'}</span>
      </div>
      <div className="radio-bars" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} ref={(el) => { if (el) bars.current[i] = el; }} />
        ))}
      </div>
      <input
        className="radio-vol"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        aria-label="Volume"
        onChange={(e) => {
          const v = Number(e.target.value);
          setVolume(v);
          radio.current?.setVolume(v);
        }}
      />
    </div>
  );
}
