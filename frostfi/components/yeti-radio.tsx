'use client';

import { useEffect, useRef, useState } from 'react';
import { LofiRadio } from '@/lib/lofi';
import { Pause, Play } from './icons';

/** YetiFM: Lofi spins like a record while the beats play. */
export function YetiRadio({ onChange }: { onChange?: (playing: boolean) => void }) {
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
        bars.current.forEach((el, i) => el && (el.style.transform = `scaleY(${0.15 + (data[2 + i * 2] / 255) * 0.9})`));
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
    onChange?.(!playing);
  };

  return (
    <div className={`yfm${playing ? ' on' : ''}`}>
      <span className="yfm-disc"><img src="/brand/lofi-head.webp" alt="" /></span>
      <div className="yfm-meta">
        <b>YetiFM</b>
        <span>{playing ? 'Now playing · snowfall beats' : 'Lofi beats to swap to'}</span>
      </div>
      <div className="yfm-bars" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => <span key={i} ref={(el) => { if (el) bars.current[i] = el; }} />)}
      </div>
      <input className="yfm-vol" type="range" min={0} max={1} step={0.01} value={volume} aria-label="Volume"
        onChange={(e) => { const v = Number(e.target.value); setVolume(v); radio.current?.setVolume(v); }} />
      <button className="yfm-play" onClick={toggle} aria-label={playing ? 'Pause YetiFM' : 'Play YetiFM'}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </div>
  );
}
