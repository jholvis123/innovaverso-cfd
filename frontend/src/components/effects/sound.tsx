'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

type Cue = 'solved' | 'notice' | 'theme';
const preference = 'ivc:sound';
let engine: AudioContext | undefined;
let snap: HTMLAudioElement | undefined;
let enabled = true;
let lastNotice = -Infinity;

function unlock() {
  if (!enabled || !window.AudioContext) return;
  try {
    engine ??= new AudioContext();
    if (engine.state === 'suspended') void engine.resume().catch(() => {});
  } catch {
    // El audio es opcional, incluso cuando el navegador prohíbe reproducirlo.
  }
}

/** Efectos cortos generados localmente: campana de aviso y destello ascendente al acertar. */
export function playCue(cue: Cue) {
  if (!enabled || document.hidden) return;
  if (cue === 'theme') {
    snap ??= new Audio('/sounds/chasquido.mp3');
    snap.volume = 0.35;
    snap.currentTime = 0;
    void snap.play().catch(() => {});
    return;
  }
  const audio = engine;
  if (audio?.state !== 'running') return;
  if (cue === 'notice') {
    if (performance.now() - lastNotice < 900) return;
    lastNotice = performance.now();
  }
  const ping = (from: number, to: number, delay: number, length: number, gain: number) => {
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length * 0.38);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(envelope).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  };
  if (cue === 'solved') {
    ping(335, 1040, 0, 0.47, 0.095);
    ping(1050, 1680, 0.12, 0.65, 0.075);
    ping(2100, 2180, 0.19, 0.72, 0.035);
  } else {
    ping(930, 870, 0, 0.36, 0.09);
    ping(1740, 1740, 0.01, 0.24, 0.025);
  }
}

const SoundContext = createContext({ audible: true, toggle: () => {} });

export function SoundProvider({ children }: { children: ReactNode }) {
  const [audible, setAudible] = useState(true);
  useEffect(() => {
    try {
      enabled = localStorage.getItem(preference) !== 'off';
    } catch {
      // El control también funciona sin almacenamiento.
    }
    setAudible(enabled);
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  const toggle = () => {
    enabled = !enabled;
    setAudible(enabled);
    try {
      localStorage.setItem(preference, enabled ? 'on' : 'off');
    } catch {
      // Solo se conserva durante la visita.
    }
    if (enabled) {
      unlock();
      playCue('theme');
    } else {
      snap?.pause();
      void engine?.close().catch(() => {});
      engine = undefined;
    }
  };
  return <SoundContext value={{ audible, toggle }}>{children}</SoundContext>;
}

export function SoundToggle() {
  const { audible, toggle } = useContext(SoundContext);
  const Icon = audible ? Volume2 : VolumeX;
  const label = audible ? 'Silenciar efectos' : 'Activar sonidos';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
      className="grid size-11 flex-none place-items-center rounded-full hover:bg-soft hover:text-accent"
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
