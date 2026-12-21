import { T_GRASS, T_ROAD, T_SAND, T_WATER } from '../game/types';
import type { Ambience, Loop } from '../game/soundscape';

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
  artifact: 0.075,
  gallop: 0.128,
  sailing: 0.105,
  dimension: .106,
  shoreline: .047,
  rigging: .047,
  excavation: .038,
  sawmill: .036,
  bazaar: .041,
  'theme-haven': .09,
  'theme-inferno': .09,
  'theme-sylvan': .09,
  'theme-necropolis': .09,
  'theme-academy': .09,
  moor: 0.095,
  treasure: 0.097,
  experience: 0.079,
  levelUp: 0.112,
  turn: 0.082,
  build: 0.104,
  battleVictory: 0.084,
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
let muted = false;
let volumePercent = 100;
let musicPercent = 65;
try {
  muted = localStorage.getItem('hero3d-muted') === '1';
  const saved = Number(localStorage.getItem('hero3d-volume'));
  if (Number.isInteger(saved) && saved > 0 && saved <= 100) volumePercent = saved;
  const music = Number(localStorage.getItem('hero3d-music') ?? '65');
  if (Number.isInteger(music) && music>=0 && music<=100) musicPercent=music;
} catch { /* Storage may be disabled. Use session settings instead. */ }
let generation = 0;
const playing = new Set<AudioBufferSourceNode>();
const last = new Map<Sfx, number>();

export const isMuted = () => muted;
export const getVolume = () => muted ? 0 : volumePercent;
export function setVolume(value: number) {
  if (!Number.isFinite(value)) return;
  const next = Math.min(100, Math.round(value));
  if (next <= 0) return setMuted(true);
  volumePercent = next;
  try { localStorage.setItem('hero3d-volume', String(next)); } catch { /* Session only. */ }
  if (mixer) mixer.output.gain.setTargetAtTime(next / 100, mixer.context.currentTime, 0.015);
  if (muted) setMuted(false);
}
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('hero3d-muted', m ? '1' : '0'); } catch { /* Session only. */ }
  generation++;
  syncLoops();
  if (!m) {
    sfx('click');
    return;
  }
  // Cancel both live tails and plays still waiting for the first decode.
  stopTravel();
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
    const path = name.startsWith('theme-') ? 'music/'+name.slice(6) : 'sfx/'+name;
    const response = await fetch(import.meta.env.BASE_URL + path + '.mp3');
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
  output.gain.value = volumePercent / 100;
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
  return { context, output, clips };
}

function sample(bus: Mixer, name: Sfx) {
  let clip = bus.clips.get(name);
  if (!clip) {
    clip = load(bus.context, name);
    bus.clips.set(name, clip);
    void clip.then(result => { if (!result) bus.clips.delete(name); });
  }
  return clip;
}

// Start time-sensitive sounds before the animation that uses them. Leave
// combat and sailing out of the menu, especially on slower connections.
export function prepareSounds(scene: 'land' | 'voyage' | 'battle') {
  const bus = unlock();
  if (!bus) return;
  const names: Sfx[] = scene === 'battle'
    ? ['battleVictory', 'lose', ...Object.keys(variedLevels) as Sfx[], 'haven', 'inferno', 'priest', 'succubus', 'boom',
       'arrow', 'bolt', 'fireball', 'meteor', 'haste', 'slow', 'bless', 'stoneskin', 'curse', 'heal', 'resurrect']
    : ['gallop', 'turn', 'pickup', 'artifact', 'treasure', 'experience', 'levelUp', 'build','dimension'];
  if (scene === 'voyage') names.push('sailing', 'moor', 'haste');
  for (const name of names) void sample(bus, name);
}

// Unlock the context during the first menu gesture. Browsers may suspend audio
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

interface Layer {
  adjust?: (gain:number,pan:number)=>void;
  stop?: ()=>void;
}
let desired: Ambience = new Map();
const layers = new Map<Loop,Layer>();
export const getMusicVolume = () => musicPercent;
export function setMusicVolume(volume:number) {
  if (!Number.isFinite(volume)) return;
  musicPercent=Math.min(100,Math.max(0,Math.round(volume)));
  try {localStorage.setItem('hero3d-music',String(musicPercent));} catch { /* Session only. */ }
  syncLoops();
}
export function setAmbience(mix:Ambience=new Map()) {
  desired=mix;
  syncLoops();
}
document.addEventListener('visibilitychange',syncLoops);
function syncLoops() {
  const silent=muted || document.hidden;
  for(const [id,layer] of layers) {
    if(!silent && desired.has(id) && (!id.startsWith('theme-')||musicPercent)) continue;
    layers.delete(id);
    layer.stop?.();
  }
  if(silent || !desired.size)return;
  const bus=unlock();
  if(!bus)return;
  const {context,output}=bus;
  for(const [id,target] of desired) {
    const music=id.startsWith('theme-');
    if(music&&!musicPercent)continue;
    const old=layers.get(id);
    if(old){old.adjust?.(target.gain,target.pan);continue;}
    // Keep at most one decoded score cached. A late decode may finish
    // after leaving town, changing heroes or switching layers.
    if(music)for(const key of bus.clips.keys())if(key.startsWith('theme-')&&key!==id)bus.clips.delete(key);
    const layer:Layer={};
    layers.set(id,layer);
    void sample(bus,id).then(clip=>{
      if(layers.get(id)!==layer)return;
      if(!clip){layers.delete(id);return;}
      const voice=context.createBufferSource(), volume=context.createGain(), pan=context.createStereoPanner();
      volume.gain.value=0;
      voice.buffer=clip.buffer;
      voice.loop=true;
      voice.connect(volume).connect(pan).connect(output);
      layer.adjust=(gain,x)=>{
        const now=context.currentTime;
        volume.gain.setTargetAtTime(clip.level*gain*(music?musicPercent/100:1),now,music?.26:.14);
        pan.pan.setTargetAtTime(x,now,.15);
      };
      layer.stop=()=>{
        const now=context.currentTime;
        volume.gain.setTargetAtTime(0,now,muted?.007:.118);
        voice.stop(now+(muted?.04:.68));
      };
      voice.onended=()=>{voice.disconnect();volume.disconnect();pan.disconnect();};
      const current=desired.get(id)!;
      layer.adjust(current.gain,current.pan);
      voice.start(0,music?0:Math.random()*clip.buffer.duration);
    });
  }
}

// Maintain the stride across consecutive movement tweens. Filter changes
// soften hoof strikes on yielding surfaces without resetting the recording.
interface Ride {
  terrain: number;
  stopTimer?: number;
  fade?: () => void;
  retune?: () => void;
}
let ride: Ride | undefined;

export function stopTravel() {
  if (!ride) return;
  clearTimeout(ride.stopTimer);
  ride.fade?.();
  ride = undefined;
}

export function travelSound(terrain: number) {
  const bus = unlock();
  if (!bus) return;
  const sailing = terrain === T_WATER;
  if (ride && (ride.terrain === T_WATER) !== sailing) stopTravel();
  if (ride) {
    clearTimeout(ride.stopTimer);
    ride.terrain = terrain;
    ride.retune?.();
    return;
  }
  const current: Ride = { terrain };
  ride = current;
  const { context, output } = bus;
  void sample(bus, sailing ? 'sailing' : 'gallop').then((clip) => {
    if (ride !== current || !clip) return;
    const voice = context.createBufferSource();
    voice.buffer = clip.buffer;
    voice.loop = true;
    voice.playbackRate.value = 0.98 + Math.random() * 0.04;
    const rumble = context.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = sailing ? 57 : 92;
    const surface = context.createBiquadFilter();
    surface.type = 'lowpass';
    surface.Q.value = -3;
    const volume = context.createGain();
    volume.gain.value = 0;
    voice.connect(rumble).connect(surface).connect(volume).connect(output);
    current.retune = () => {
      const t = current.terrain;
      const cutoff = sailing ? 14500 : t === T_ROAD ? 12500 : t === T_GRASS ? 3600 : t === T_SAND ? 1900 : 6500;
      surface.frequency.setTargetAtTime(cutoff, context.currentTime, 0.038);
      volume.gain.setTargetAtTime(clip.level * (t === T_SAND ? 0.78 : 1), context.currentTime, 0.007);
    };
    current.fade = () => {
      const now = context.currentTime;
      volume.gain.setTargetAtTime(0, now, 0.034);
      voice.stop(now + 0.17);
    };
    voice.onended = () => {
      playing.delete(voice);
      voice.disconnect();
      rumble.disconnect();
      surface.disconnect();
      volume.disconnect();
    };
    current.retune();
    playing.add(voice);
    voice.start(0, sailing ? Math.random()*clip.buffer.duration : 0);
  });
}

export function finishStride() {
  // The next step starts in the same task. A pause, encounter or arrival ends the ride.
  if (ride) ride.stopTimer = window.setTimeout(stopTravel, 35);
}

export function sfx(name: Sfx, options: Playback = {}) {
  const bus = unlock();
  if (!bus) return;
  const request = generation;
  const { context, output } = bus;
  const requestedAt = context.currentTime;
  void sample(bus, name).then((clip) => {
    const now = context.currentTime;
    if (!clip || muted || generation !== request || now - requestedAt > 0.45) return;
    // Quick victories can grant XP, a level and the campaign win in the same frame.
    const fanfare = now - (last.get('battleVictory') ?? -Infinity) < 1.4;
    if (fanfare && name === 'win') return;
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
    const rewardGain = fanfare && (name === 'levelUp' || name === 'experience') ? 0.38 : 1;
    const volume = clip.level * (options.gain ?? 1) * rewardGain;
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
