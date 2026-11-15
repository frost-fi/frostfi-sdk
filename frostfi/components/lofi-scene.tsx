'use client';

import { useEffect, useRef, useState } from 'react';
import { LofiRadio } from '@/lib/lofi';
import { Pause, Play } from './icons';
import { Snow } from './snow';

/** The YetiSwap room: Lofi's sky over the ice, slow clouds, snow, and YetiFM in the corner. */
export function LofiScene() {
  const [playing, setPlaying] = useState(false);
  return (
    <div className={`lofi${playing ? ' playing' : ''}`}>
      <img className="lofi-sky" src="/brand/sky.webp" alt="" />
      <Snow density={0.6} wind={0.15} />
      <img className="lofi-car" src="/brand/yeti-car.webp" alt="" />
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
          const v = data[2 + i * 2] / 255;
          if (el) el.style.transform = `scaleY(${0.12 + v * 0.95})`;
        });
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      bars.current.forEach((el) => el && (el.style.transform = 'scaleY(0.12)'));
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
      <div className="radio-art">
        <img src="/brand/yeti-meditate.webp" alt="" />
        <span className="radio-live">{playing ? '● On air' : 'YetiFM'}</span>
        <div className="radio-bars" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} ref={(el) => { if (el) bars.current[i] = el; }} />
          ))}
        </div>
      </div>
      <div className="radio-row">
        <button className="radio-play" onClick={toggle} aria-label={playing ? 'Pause YetiFM' : 'Play YetiFM'}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <div className="radio-meta">
          <b>YetiFM</b>
          <span>snowfall beats</span>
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
    </div>
  );
}
