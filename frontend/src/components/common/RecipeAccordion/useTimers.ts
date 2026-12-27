import { useCallback, useEffect, useRef, useState } from 'react';

export interface Timer {
  id: string;
  label: string;
  endsAt: number;
  remaining: number; // seconds
}

const beep = (audio: AudioContext) => {
  [0, 0.4, 0.8].forEach((offset) => {
    const oscillator = audio.createOscillator();
    oscillator.frequency.value = 880;
    oscillator.connect(audio.destination);
    oscillator.start(audio.currentTime + offset);
    oscillator.stop(audio.currentTime + offset + 0.25);
  });
};

export const useTimers = (onDone: (label: string) => void) => {
  const [timers, setTimers] = useState<Timer[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const announced = useRef(new Set<string>());
  const running = timers.some((t) => t.remaining > 0);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      // Based on the end time, so a throttled background tab stays accurate
      setTimers((prev) => prev.map((t) => ({ ...t, remaining: Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000)) })));
    }, 500);
    return () => clearInterval(interval);
  }, [running]);

  useEffect(() => {
    timers
      .filter((t) => t.remaining === 0 && !announced.current.has(t.id))
      .forEach((t) => {
        announced.current.add(t.id);
        if (audioRef.current) beep(audioRef.current);
        navigator.vibrate?.([300, 150, 300]);
        onDone(t.label);
      });
  }, [timers, onDone]);

  useEffect(() => () => {
    audioRef.current?.close().catch(() => {});
    audioRef.current = null;
  }, []);

  const start = useCallback((id: string, label: string, seconds: number) => {
    // Created on a click, otherwise the browser blocks sound
    if (!audioRef.current && 'AudioContext' in window) audioRef.current = new AudioContext();
    announced.current.delete(id);
    setTimers((prev) => [...prev.filter((t) => t.id !== id), { id, label, endsAt: Date.now() + seconds * 1000, remaining: seconds }]);
  }, []);

  const dismiss = useCallback((id: string) => {
    announced.current.delete(id);
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { timers, running, start, dismiss };
};
