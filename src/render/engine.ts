import * as THREE from 'three';
import { graphics } from '../core/preferences';
import { clamp } from '../core/util';

/** A screen that owns a scene and a camera and receives input while active. */
export interface View {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number): void;
  onPointerDown?(e: PointerEvent): void;
  onPointerMove?(e: PointerEvent): void;
  onPointerLeave?(e: PointerEvent): void;
  onPointerUp?(e: PointerEvent): void;
  onClick?(e: PointerEvent): void;
  onWheel?(e: WheelEvent): void;
  onKey?(e: KeyboardEvent, down: boolean): void;
}

interface Tween {
  t: number;
  dur: number;
  fn: (k: number) => void;
  done: () => void;
}

export const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
export const easeOut = (k: number) => 1 - (1 - k) * (1 - k);

export class Engine {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  view: View | null = null;
  /** Animation speed multiplier. */
  speed = 1;
  /** When false, keyboard and pointer input is not forwarded to the view (a dialog is open). */
  inputEnabled = () => true;
  /** Static menus can share a low-rate backdrop. Keep active animations at full speed. */
  covered = () => false;
  keys = new Set<string>();
  private tweens: Tween[] = [];
  private last = performance.now();
  private down: { x: number; y: number; button: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.applyGraphics();
    window.addEventListener('resize', () => this.applyGraphics());

    canvas.addEventListener('pointerdown', (e) => {
      this.down = { x: e.clientX, y: e.clientY, button: e.button };
      canvas.setPointerCapture(e.pointerId);
      this.view?.onPointerDown?.(e);
    });
    canvas.addEventListener('pointermove', (e) => this.view?.onPointerMove?.(e));
    canvas.addEventListener('pointerleave', (e) => this.view?.onPointerLeave?.(e));
    canvas.addEventListener('pointerup', (e) => {
      this.view?.onPointerUp?.(e);
      const d = this.down;
      this.down = null;
      if (d && d.button === e.button && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) this.view?.onClick?.(e);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.view?.onWheel?.(e);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (!this.inputEnabled() || (e.target as HTMLElement).tagName === 'INPUT') return;
      this.keys.add(e.code);
      this.view?.onKey?.(e, true);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.view?.onKey?.(e, false);
    });
    window.addEventListener('blur', () => this.keys.clear());

    this.renderer.setAnimationLoop(() => this.frame());
  }

  private resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.view) {
      this.view.camera.aspect = w / h;
      this.view.camera.updateProjectionMatrix();
    }
  }

  applyGraphics() {
    const profile = graphics.get();
    const scale = profile === 'Quality' ? 2 : profile === 'Balanced' ? 1.25 : 1;
    const ratio = Math.min(window.devicePixelRatio, scale);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = profile !== 'Performance';
    const resolution = profile === 'Quality' ? 2048 : 1024;
    this.view?.scene.traverse(node => {
      if (!(node instanceof THREE.DirectionalLight) || !node.castShadow) return;
      const shadow = node.shadow;
      if (shadow.mapSize.x === resolution && this.renderer.shadowMap.enabled) return;
      shadow.dispose();
      shadow.map = null;
      shadow.mapSize.set(resolution, resolution);
    });
    this.resize();
  }

  setView(v: View | null) {
    this.view = v;
    this.keys.clear();
    this.applyGraphics();
  }

  private frame() {
    const now = performance.now();
    if (this.covered() && !this.tweens.length && now-this.last < 95) return;
    const dt = clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt * this.speed;
      const k = clamp(tw.t / tw.dur, 0, 1);
      tw.fn(k);
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.done();
      }
    }
    if (this.view) {
      this.view.update(dt);
      this.renderer.render(this.view.scene, this.view.camera);
    }
  }

  /** Runs `fn` every frame with progress 0..1 and resolves when it reaches 1. */
  tween(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((done) => {
      if (dur <= 0) {
        fn(1);
        done();
      } else this.tweens.push({ t: 0, dur, fn, done });
    });
  }

  wait(sec: number): Promise<void> {
    return this.tween(sec, () => {});
  }
}

/** Orbiting camera: looks at a ground target from a yaw/pitch/distance. */
export class OrbitCam {
  camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
  target = new THREE.Vector3();
  yaw = 0;
  pitch = 0.95;
  dist = 18;
  minDist = 6;
  maxDist = 42;
  minPitch = 0.35;
  maxPitch = 1.45;
  bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };
  private drag: { x: number; y: number; button: number } | null = null;

  apply() {
    const b = this.bounds;
    this.target.x = clamp(this.target.x, b.minX, b.maxX);
    this.target.z = clamp(this.target.z, b.minZ, b.maxZ);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      this.target.y + sp * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist,
    );
    this.camera.lookAt(this.target);
  }

  /** Moves the target relative to the view direction. */
  pan(right: number, forward: number) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.target.x += right * c - forward * s;
    this.target.z += -right * s - forward * c;
  }

  pointerDown(e: PointerEvent) {
    if (e.button === 2 || e.button === 1) this.drag = { x: e.clientX, y: e.clientY, button: e.button };
  }

  pointerMove(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.button === 2) {
      this.yaw -= dx * 0.006;
      this.pitch = clamp(this.pitch + dy * 0.005, this.minPitch, this.maxPitch);
    } else {
      const k = this.dist * 0.0016;
      this.pan(-dx * k, dy * k);
    }
  }

  pointerUp() {
    this.drag = null;
  }

  wheel(e: WheelEvent) {
    this.dist = clamp(this.dist * (e.deltaY > 0 ? 1.12 : 1 / 1.12), this.minDist, this.maxDist);
  }
}

/** A camera-facing text label drawn on a canvas. */
export function textSprite(text: string, color = '#ffffff', size = 64, bg?: string): THREE.Sprite {
  const pad = size * 0.35;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `bold ${size}px Georgia, serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width + pad * 2);
  const h = Math.ceil(size * 1.35);
  c.width = w;
  c.height = h;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  if (bg) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, size * 0.25);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.stroke();
  } else {
    ctx.lineWidth = size * 0.14;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, w / 2, h / 2);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(w / h, 1, 1);
  sprite.renderOrder = 10;
  sprite.userData.aspect = w / h;
  return sprite;
}

export function disposeSprite(s: THREE.Sprite) {
  s.material.map?.dispose();
  s.material.dispose();
}

/** Shows text that drifts upward and fades, then removes itself. */
export function floatText(engine: Engine, scene: THREE.Scene, text: string, pos: THREE.Vector3, color = '#ffffff', scale = 0.6) {
  const s = textSprite(text, color);
  s.scale.set(s.userData.aspect * scale, scale, 1);
  s.position.copy(pos);
  scene.add(s);
  const y0 = pos.y;
  engine.tween(1.3, (k) => {
    s.position.y = y0 + k * 1.1;
    s.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  }).then(() => {
    scene.remove(s);
    disposeSprite(s);
  });
}
