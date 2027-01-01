"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type Audio = { kind: "preset"; value: string } | { kind: "url"; value: string };
type Handle = { stop: () => void };

/** One shared audio engine for the whole page (sound keeps playing while you click around the site). */
const eng: { ctx: AudioContext | null; master: GainNode | null; cur: Handle | null; key: string; vol: number } = { ctx: null, master: null, cur: null, key: "", vol: 0.5 };

function context(): AudioContext | null {
  try {
    if (!eng.ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      eng.ctx = new C();
      eng.master = eng.ctx.createGain();
      eng.master.gain.value = eng.vol;
      eng.master.connect(eng.ctx.destination);
    }
    return eng.ctx;
  } catch { return null; }
}

function noiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Each preset builds a small graph of nodes and returns something that stops it. All of it is made live; nothing is downloaded. */
function build(ctx: AudioContext, out: AudioNode, preset: string): Handle {
  const nodes: AudioNode[] = [];
  const timers: number[] = [];
  const srcs: (AudioScheduledSourceNode)[] = [];
  const add = <T extends AudioNode>(n: T): T => { nodes.push(n); return n; };
  const noise = (filter: BiquadFilterType, freq: number, q = 0.7, gain = 0.5): GainNode => {
    const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx); s.loop = true; srcs.push(s);
    const f = add(ctx.createBiquadFilter()); f.type = filter; f.frequency.value = freq; f.Q.value = q;
    const g = add(ctx.createGain()); g.gain.value = gain;
    s.connect(f); f.connect(g); s.start();
    return g;
  };
  const lfo = (target: AudioParam, rate: number, depth: number) => {
    const o = ctx.createOscillator(); o.frequency.value = rate; srcs.push(o);
    const g = add(ctx.createGain()); g.gain.value = depth; o.connect(g); g.connect(target); o.start();
  };
  const tone = (freq: number, type: OscillatorType, gain: number, detune = 0): GainNode => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune; srcs.push(o);
    const g = add(ctx.createGain()); g.gain.value = gain; o.connect(g); o.start();
    return g;
  };
  const ping = (freq: number, len: number, gain: number, dest: AudioNode) => {
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = freq;
    const g = ctx.createGain(); const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.1);
  };
  const every = (ms: () => number, fn: () => void) => { const tick = () => { fn(); timers.push(window.setTimeout(tick, ms())); }; timers.push(window.setTimeout(tick, 400)); };

  switch (preset) {
    case "waves": { const g = noise("lowpass", 700, 0.5, 0.0); lfo(g.gain, 0.11, 0.35); g.gain.value = 0.4; g.connect(out); const h = noise("highpass", 1800, 0.5, 0.05); lfo(h.gain, 0.11, 0.05); h.connect(out); break; }
    case "wind": { const g = noise("bandpass", 500, 0.8, 0.0); g.gain.value = 0.35; lfo(g.gain, 0.07, 0.25); g.connect(out); const h = noise("bandpass", 1200, 2, 0.08); lfo(h.gain, 0.13, 0.06); h.connect(out); break; }
    case "rain": { const g = noise("highpass", 1500, 0.5, 0.25); g.connect(out); const h = noise("lowpass", 400, 0.5, 0.12); h.connect(out); break; }
    case "fire": {
      const g = noise("lowpass", 250, 0.5, 0.25); g.connect(out);
      every(() => 60 + Math.random() * 260, () => { const b = ctx.createBufferSource(); b.buffer = noiseBuffer(ctx, 1); const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500 + Math.random() * 3000; const e = ctx.createGain(); const t = ctx.currentTime; e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.18 * Math.random() + 0.04, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.05); b.connect(f); f.connect(e); e.connect(out); b.start(t); b.stop(t + 0.2); });
      break;
    }
    case "chimes": { const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]; every(() => 1400 + Math.random() * 2600, () => ping(scale[Math.floor(Math.random() * scale.length)]!, 3.2, 0.12, out)); break; }
    case "space": { for (const [f, d] of [[110, -6], [164.81, 5], [220, -3], [277.18, 8]] as const) { const g = tone(f, "sine", 0.07, d); lfo(g.gain, 0.05 + Math.random() * 0.08, 0.04); g.connect(out); } break; }
    case "synth": { for (const [f, d] of [[130.81, -8], [196, 6], [261.63, -4], [329.63, 9]] as const) { const o = tone(f, "sawtooth", 0.025, d); const lp = add(ctx.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 700; lfo(lp.frequency, 0.08, 350); o.connect(lp); lp.connect(out); } break; }
    case "hum": { const g = tone(55, "sine", 0.12); g.connect(out); const h = tone(110.3, "triangle", 0.04); lfo(h.gain, 0.2, 0.02); h.connect(out); every(() => 2500 + Math.random() * 4000, () => ping(1200 + Math.random() * 1200, 0.12, 0.03, out)); break; }
    case "night": { const g = tone(55, "sine", 0.1); lfo(g.gain, 0.06, 0.05); g.connect(out); const h = tone(82.41, "triangle", 0.05, 7); lfo(h.gain, 0.04, 0.03); h.connect(out); const w = noise("lowpass", 300, 0.5, 0.0); w.gain.value = 0.08; lfo(w.gain, 0.05, 0.06); w.connect(out); break; }
  }
  return { stop: () => { timers.forEach((t) => window.clearTimeout(t)); srcs.forEach((s) => { try { s.stop(); } catch { /* already stopped */ } }); nodes.forEach((n) => { try { n.disconnect(); } catch { /* fine */ } }); } };
}

function startUrl(url: string): Handle {
  const a = new window.Audio(url); a.loop = true; a.volume = eng.vol; a.crossOrigin = "anonymous";
  void a.play().catch(() => { /* blocked until a click; the caller tries again on the next click */ });
  const v = window.setInterval(() => { a.volume = eng.vol; }, 400);
  return { stop: () => { window.clearInterval(v); a.pause(); a.src = ""; } };
}

const keyOf = (a: Audio | null) => (a ? `${a.kind}:${a.value}` : "");

/** Starts (or switches to) a sound. Returns false when the browser still refuses (needs a click first). */
export function playAudio(a: Audio | null): boolean {
  const key = keyOf(a);
  if (key === eng.key && eng.cur) { const c = eng.ctx; if (c && c.state === "suspended") void c.resume(); return true; }
  eng.cur?.stop(); eng.cur = null; eng.key = "";
  if (!a) return true;
  if (a.kind === "url") { eng.cur = startUrl(a.value); eng.key = key; return true; }
  const ctx = context();
  if (!ctx || !eng.master) return false;
  if (ctx.state === "suspended") void ctx.resume();
  eng.cur = build(ctx, eng.master, a.value); eng.key = key;
  return true;
}
export function stopAudio() { eng.cur?.stop(); eng.cur = null; eng.key = ""; }
export function setVolume(v: number) { eng.vol = v; if (eng.master) eng.master.gain.value = v; }

const SOUND_KEY = "nv_sound";   // "off" = the visitor muted it; anything else = on
const VOL_KEY = "nv_volume";
const read = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } };

/**
 * The floating Sound button. Picking a sound theme is a click, so the sound starts right then (ThemeChoiceButton calls playAudio).
 * After a full page reload browsers may hold the sound back until the first click or key press; then it starts by itself.
 */
export function ThemeAudio({ audio }: { audio: Audio | null }) {
  const [muted, setMuted] = useState(false);
  const [vol, setVol] = useState(50);
  const [waiting, setWaiting] = useState(false);
  const audioRef = useRef(audio);
  audioRef.current = audio;

  useEffect(() => { setMuted(read(SOUND_KEY) === "off"); const v = Number(read(VOL_KEY)); if (v >= 0 && v <= 100 && read(VOL_KEY) !== null) { setVol(v); setVolume(v / 100); } else setVolume(0.5); }, []);

  const apply = useCallback(() => {
    const a = audioRef.current;
    if (!a || read(SOUND_KEY) === "off") { stopAudio(); setWaiting(false); return; }
    const ok = playAudio(a);
    const running = ok && (eng.ctx ? eng.ctx.state === "running" : true);
    setWaiting(!running);
  }, []);

  // The theme changed (or the page loaded): follow it. If the browser refuses, wait for the first click / key.
  useEffect(() => {
    apply();
    const unlock = () => { apply(); };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    const vis = () => { const c = eng.ctx; if (!c) return; if (document.hidden) void c.suspend(); else if (read(SOUND_KEY) !== "off") void c.resume(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); document.removeEventListener("visibilitychange", vis); };
  }, [audio?.kind, audio?.value, apply]);

  if (!audio) return null;
  const toggle = () => { const next = !muted; setMuted(next); write(SOUND_KEY, next ? "off" : "on"); if (next) stopAudio(); else apply(); };
  return (
    <div className="theme-audio" role="group" aria-label="Theme sound">
      <button type="button" onClick={toggle} title={muted ? "Turn the theme sound on" : "Turn the theme sound off"} aria-pressed={!muted}>{muted ? "🔇" : "🔊"}</button>
      {!muted && (
        <input type="range" min={0} max={100} value={vol} aria-label="Volume" onChange={(e) => { const v = Number(e.target.value); setVol(v); write(VOL_KEY, String(v)); setVolume(v / 100); }} />)}
      {waiting && !muted && <span className="theme-audio-note">click anywhere to start the sound</span>}
    </div>
  );
}

/** A theme button that starts that theme's sound immediately when clicked (the click is what lets the browser play sound). */
export function ThemeChoiceButton({ audio, className, children }: { audio: Audio | null; className?: string; children: ReactNode }) {
  return <button className={className} onClick={() => { if (read(SOUND_KEY) !== "off") playAudio(audio); else if (!audio) stopAudio(); }}>{children}</button>;
}
