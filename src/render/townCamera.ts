import * as THREE from 'three';
import { OrbitCam } from './engine';

const clamp = THREE.MathUtils.clamp;
type Point = { x: number; y: number };

// The camera stays above the skyline. Narrowing its field of view lets the
// player inspect a roof without driving through the buildings in front of it.
export class TownCamera extends OrbitCam {
  private zoom = 1;
  private span = 0;
  private fingers = new Map<number, Point>();
  private origin?: Point;
  private moved = false;
  private panDrag = false;

  constructor(private initialPitch = Math.PI / 6) {
    super();
    this.camera.near = 0.25;
    this.bounds = { minX: -10, maxX: 10, minZ: -7.5, maxZ: 7.5 };
    this.reset();
  }

  reset() {
    this.yaw = 0;
    this.pitch = this.initialPitch;
    this.zoom = 1;
    this.target.set(0, 1.67, 0);
  }

  frame(area: DOMRect) {
    const { top, height, width } = area;
    const aspect = Math.max(1, width) / Math.max(1, height);
    this.span = Math.max(11.76 / aspect, 7.79) / this.zoom;
    this.dist = Math.max(23, (11.5 * innerHeight) / Math.max(1, width), (13.15 * innerHeight) / Math.max(height, 1));
    this.camera.far = this.dist + 150;
    this.apply();
    this.camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan((this.span * innerHeight) / (this.dist * Math.max(1, height))),
    );
    this.camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight / 2 - top - height / 2, innerWidth, innerHeight);
    this.camera.updateMatrixWorld();
  }

  get state() {
    return [this.yaw, this.pitch, this.target.x, this.target.z, this.zoom].join();
  }

  magnify(factor: number, clientX?: number, clientY?: number) {
    const next = clamp(this.zoom * factor, 0.78, 5);
    if (next === this.zoom) return;
    if (clientX !== undefined && clientY !== undefined) {
      // Recenter towards the point under the pointer on the focal plane.
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2((2 * clientX) / innerWidth - 1, 1 - (2 * clientY) / innerHeight),
        this.camera,
      );
      const hit = ray.ray.intersectPlane(
        new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.target.y),
        new THREE.Vector3(),
      );
      if (hit) this.target.lerp(hit, 1 - this.zoom / next);
    }
    if (next <= 1) this.target.set(0, 1.67, 0);
    this.zoom = next;
  }

  private slide(dx: number, dy: number, height: number) {
    const k = (2 * this.span) / height;
    this.pan(-dx * k, (dy * k) / Math.sin(this.pitch));
  }

  key(code: string) {
    const step = this.span * 0.11;
    switch (code) {
      case 'KeyQ':
        this.yaw -= Math.PI / 12;
        break;
      case 'KeyR':
        this.yaw += Math.PI / 12;
        break;
      case 'KeyW':
      case 'ArrowUp':
        this.pan(0, step);
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.pan(0, -step);
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.pan(-step, 0);
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.pan(step, 0);
        break;
      case 'Equal':
      case 'NumpadAdd':
        this.magnify(1.25);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        this.magnify(0.8);
        break;
      case 'Home':
      case 'Digit0':
        this.reset();
        break;
      default:
        return false;
    }
    return true;
  }

  // All listeners live on the town surface, which is removed on exit.
  bind(
    surface: HTMLElement,
    changed: () => void,
    hover: (e: PointerEvent | null) => void,
    pick: (e: PointerEvent) => void,
  ) {
    surface.oncontextmenu = (e) => e.preventDefault();
    surface.onwheel = (e) => {
      e.preventDefault();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? surface.clientHeight : 1);
      this.magnify(Math.exp(-clamp(pixels * 0.0017, -0.65, 0.65)), e.clientX, e.clientY);
      changed();
    };
    surface.onpointerdown = (e) => {
      if (!this.fingers.size) {
        this.moved = false;
        this.panDrag = e.button === 1 || e.shiftKey;
        this.origin = { x: e.clientX, y: e.clientY };
      } else this.moved = true;
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Capture on the badge for a tap, then move capture to the landscape
      // once a drag starts. A quick drag off a badge must still end here.
      const badge = (e.target as Element).closest('button');
      (badge ?? surface).setPointerCapture(e.pointerId);
      if (e.button === 1) e.preventDefault();
    };
    surface.onpointerleave = () => hover(null);
    surface.onpointermove = (e) => {
      const last = this.fingers.get(e.pointerId);
      if (!last) {
        if (e.target === surface && !this.fingers.size) hover(e);
        return;
      }
      const x = e.clientX,
        y = e.clientY;
      if (!this.moved && this.origin && Math.hypot(x - this.origin.x, y - this.origin.y) < 5) return;
      this.moved = true;
      surface.setPointerCapture(e.pointerId);
      surface.classList.add('dragging');
      const other = [...this.fingers.values()].find((point) => point !== last);
      if (other) {
        const d = Math.hypot(last.x - other.x, last.y - other.y);
        if (d > 5) this.magnify(Math.hypot(x - other.x, y - other.y) / d, (x + other.x) / 2, (y + other.y) / 2);
        this.slide((x - last.x) / 2, (y - last.y) / 2, surface.clientHeight);
      } else if (this.panDrag) this.slide(x - last.x, y - last.y, surface.clientHeight);
      else {
        this.yaw -= (x - last.x) * 0.007;
        this.pitch = clamp(this.pitch + (y - last.y) * 0.005, 0.35, 1.24);
      }
      last.x = x;
      last.y = y;
      changed();
    };
    const release = (e: PointerEvent) => {
      if (!this.fingers.delete(e.pointerId)) return;
      if (!this.fingers.size) {
        surface.classList.remove('dragging');
        if (e.type === 'pointerup' && !this.moved && e.button === 0 && e.target === surface) pick(e);
      }
    };
    surface.onpointercancel = surface.onpointerup = release;
    surface.addEventListener('lostpointercapture', (e) => {
      if (e.target === surface) release(e);
    });
    surface.addEventListener(
      'click',
      (e) => {
        if (this.moved && e.detail) e.stopPropagation();
      },
      true,
    );
  }
}
