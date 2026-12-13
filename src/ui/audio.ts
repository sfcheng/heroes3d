/** Local one-shots. The browser never needs an API key or a generation request. */
const variedLevels = {
  step: 0.071,
  swing: 0.094,
  rush: 0.088,
  sweep: 0.098,
  snarl: 0.09,
  wingbeat: 0.086,
  blade: 0.128,
  bladeHeavy: 0.14,
  fork: 0.117,
  lance: 0.146,
  staff: 0.125,
  whip: 0.112,
  scythe: 0.115,
  claw: 0.104,
  bite: 0.127,
  slam: 0.143,
  hoof: 0.136,
  cloth: 0.14,
  hide: 0.132,
  rock: 0.131,
  plate: 0.115,
  hit: 0.13,
  flyby: 0.081,
  shoot: 0.128,
  arrowHit: 0.129,
  death: 0.122,
  charge: 0.043,
};
const levels = {
  ...variedLevels,
  click: 0.048,
  pickup: 0.087,
  turn: 0.082,
  build: 0.104,
  win: 0.113,
  lose: 0.106,
  haven: 0.13,
  inferno: 0.132,
  priest: 0.117,
  succubus: 0.111,
  boom: 0.158,
  arrow: 0.115,
  bolt: 0.176,
  fireball: 0.183,
  meteor: 0.123,
  haste: 0.085,
  slow: 0.09,
  bless: 0.088,
  stoneskin: 0.117,
  curse: 0.09,
  heal: 0.093,
  resurrect: 0.107,
};
export type Sfx = keyof typeof levels;
export const isSfx = (name: string): name is Sfx => Object.hasOwn(levels, name);

interface Playback {
  pan?: number;
  /** Pan from the origin to the destination over the visual's flight time. */
  endPan?: number;
  travel?: number;
  delay?: number;
  speed?: number;
  pitch?: number;
  gain?: number;
}
interface Clip {
  buffer: AudioBuffer;
  level: number;
  offset: number;
}
interface Mixer {
  context: AudioContext;
  output: GainNode;
  clips: Map<Sfx, Promise<Clip | null>>;
}

let mixer: Mixer | undefined;
let muted = localStorage.getItem('hero3d-muted') === '1';
let generation = 0;
const playing = new Set<AudioBufferSourceNode>();
const last = new Map<Sfx, number>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('hero3d-muted', m ? '1' : '0');
  generation++;
  if (!m) {
    sfx('click');
    return;
  }
  // Cancel both live tails and plays still waiting for the first decode.
  for (const voice of playing) voice.stop();
  playing.clear();
  last.clear();
}

// Match each clip's strongest 30 ms to its intended mix level. Measure both
// channels to avoid boosting stereo sounds which cancel when summed to mono.
function measure(buffer: AudioBuffer, name: Sfx): Clip {
  const windowSize = Math.round(buffer.sampleRate * 0.03);
  let peak = 0,
    loudest = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += windowSize) {
      let power = 0;
      const end = Math.min(i + windowSize, data.length);
      for (let j = i; j < end; j++) {
        const value = data[j];
        peak = Math.max(peak, Math.abs(value));
        power += value * value;
      }
      loudest = Math.max(loudest, Math.sqrt(power / windowSize));
    }
  }
  const level = Math.min(levels[name] / Math.max(0.001, loudest), 0.63 / Math.max(0.001, peak));
  // Trim quiet lead-ins so contact begins on the first recoil frame.
  const offsets: Partial<Record<Sfx, number>> = { click: 0.029, blade: 0.049, rush: 0.052 };
  return { buffer, level, offset: offsets[name] ?? 0 };
}

async function load(context: AudioContext, name: Sfx) {
  try {
    const response = await fetch(import.meta.env.BASE_URL + 'sfx/' + name + '.mp3');
    if (!response.ok) throw Error('HTTP ' + response.status);
    return measure(await context.decodeAudioData(await response.arrayBuffer()), name);
  } catch {
    console.warn('Could not load game sound', name);
    return null;
  }
}

function init(): Mixer {
  const context = new AudioContext({ latencyHint: 'interactive' });
  const output = context.createGain();
  const cut = context.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 38;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 6;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.16;
  output.connect(cut).connect(limiter).connect(context.destination);
  const clips = new Map<Sfx, Promise<Clip | null>>();
  for (const name of Object.keys(levels) as Sfx[]) clips.set(name, load(context, name));
  return { context, output, clips };
}

// Start decoding during the first menu gesture. Browsers may suspend audio
// until a gesture, including when a saved campaign is resumed.
function unlock() {
  if (muted) return;
  try {
    mixer ??= init();
    if (mixer.context.state === 'suspended') void mixer.context.resume().catch(() => {});
    return mixer;
  } catch {
    return undefined;
  }
}
window.addEventListener('pointerdown', unlock, { once: true, capture: true });
window.addEventListener('keydown', unlock, { once: true, capture: true });

export function sfx(name: Sfx, options: Playback = {}) {
  const bus = unlock();
  if (!bus) return;
  const request = generation;
  const { context, output, clips } = bus;
  const requestedAt = context.currentTime;
  void clips.get(name)?.then((clip) => {
    const now = context.currentTime;
    if (!clip || muted || generation !== request || now - requestedAt > 0.45) return;
    // One sound per simultaneous group of casualties, even for a full 3x3 blast.
    if (now - (last.get(name) ?? -Infinity) < 0.05 || playing.size >= 12) return;
    last.set(name, now);
    const voice = context.createBufferSource();
    const pan = context.createStereoPanner();
    const envelope = context.createGain();
    const speed = options.speed ?? 1;
    const start = now + (options.delay ?? 0) / speed;
    const variation = Object.hasOwn(variedLevels, name) ? 1 + (Math.random() - 0.5) * 0.13 : 1;
    const pitch = (options.pitch ?? 1) * variation;
    // Shorten the tails at 2x and 4x without pitching the whole mix up octaves.
    const rate = pitch * (1 + 0.065 * Math.log2(speed));
    voice.buffer = clip.buffer;
    voice.playbackRate.value = rate;
    const duration = (clip.buffer.duration - clip.offset) / rate;
    const length = duration / Math.sqrt(speed);
    const volume = clip.level * (options.gain ?? 1);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + 0.002);
    envelope.gain.setValueAtTime(volume, start + length * (speed > 1 ? 0.57 : 0.86));
    envelope.gain.linearRampToValueAtTime(0, start + length);
    pan.pan.setValueAtTime(options.pan ?? 0, start);
    if (options.endPan !== undefined && options.travel) {
      pan.pan.linearRampToValueAtTime(options.endPan, start + Math.min(length * 0.84, options.travel / speed));
    }
    voice.connect(envelope).connect(pan).connect(output);
    playing.add(voice);
    voice.onended = () => {
      playing.delete(voice);
      voice.disconnect();
      envelope.disconnect();
      pan.disconnect();
    };
    voice.start(start, clip.offset);
    voice.stop(start + length);
  });
}
