import type { AudioContextLike, GainLike } from './beeper';

export type SoundProfile = 'clean' | 'piezo';

export interface ProfileOutput {
  set(profile: SoundProfile): void;
}

/** Approximation of a small piezo and plastic enclosure. The response is synthesized. */
export function connectProfile(context: AudioContextLike, source: GainLike): ProfileOutput | null {
  if (!context.createBiquadFilter || !context.createWaveShaper) {
    source.connect(context.destination);
    return null;
  }
  const clean = context.createGain();
  const piezo = context.createGain();
  const highPass = context.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 520;
  highPass.Q.value = 0.7;
  const peak = context.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = 2800;
  peak.Q.value = 1.4;
  peak.gain.value = 7;
  const lowPass = context.createBiquadFilter();
  lowPass.type = 'lowpass';
  lowPass.frequency.value = 5300;
  lowPass.Q.value = 0.7;
  const limiter = context.createWaveShaper();
  limiter.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.19 * Math.tanh((i / 512 - 1) / 0.19));
  limiter.oversample = '2x';
  source.connect(clean);
  clean.connect(context.destination);
  source.connect(highPass);
  highPass.connect(peak);
  peak.connect(lowPass);
  lowPass.connect(limiter);
  limiter.connect(piezo as GainNode);
  piezo.connect(context.destination);
  const set = (profile: SoundProfile): void => {
    clean.gain.value = profile === 'clean' ? 1 : 0;
    piezo.gain.value = profile === 'piezo' ? 1 : 0;
  };
  set('clean');
  return { set };
}
