import * as THREE from 'three';
import type { SpellDef } from '../data/spells';
import { arrowArt, mask, plumeMaterial } from './effectArt';
import { rockGeometry, BAKED_MATERIAL } from './models';

type Vec = THREE.Vector3;
type Path = (k: number) => Vec;
const V = THREE.Vector3;
const tau = Math.PI * 2;
const up = new V(0, 1, 0);
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const envelope = (k: number) => Math.min(1, k * 6, (1 - k) * 3);
const ease = (k: number) => 1 - (1 - k) ** 3;
const radiant = 0xffbc39,
  infernal = 0xff4015,
  arcane = 0x46bbff;
const floor = (p: Vec) => p.clone().setY(0.046);
const offset = (p: Vec, x: number, y: number, z: number) => p.clone().add(new V(x, y, z));
const between = (a: Vec, b: Vec, k: number) => new V().lerpVectors(a, b, k);
const bearing = (a: Vec, b: Vec) => b.clone().sub(a).setY(0).normalize();

interface Track {
  time: number;
  life: number;
  frame: (k: number) => void;
  mesh?: THREE.Mesh;
}

/** A local timeline, advanced in combat seconds. Game events wait only for the
 * contact frame. Secondary effects can finish while the next action begins. */
export class CombatEffects extends THREE.Group {
  private active = new Set<Track>();
  private light = new THREE.PointLight(0xffffff, 0, 3.6, 1.7);
  constructor(private camera: THREE.Camera) {
    super();
    this.add(this.light);
  }

  private run(life: number, frame: Track['frame'], mesh?: THREE.Mesh, delay = 0) {
    if (mesh) {
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.add(mesh);
    }
    this.active.add({ life, time: -delay, frame, mesh });
  }

  private release(track: Track) {
    const m = track.mesh;
    if (m) {
      this.remove(m);
      if (m instanceof THREE.InstancedMesh) m.dispose();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.active.delete(track);
  }

  update(dt: number) {
    this.light.intensity = 0;
    for (const track of this.active) {
      track.time += dt;
      if (track.time < 0) continue;
      // Keep one representative frame when a slow frame at 4x spans the
      // entire effect. The next tick still retires it on the original clock.
      if (track.time >= track.life && track.time - dt > 0) {
        this.release(track);
        continue;
      }
      if (track.mesh) track.mesh.visible = true;
      track.frame(track.time >= track.life ? 0.52 : track.time / track.life);
    }
  }

  dispose() {
    for (const track of this.active) this.release(track);
    this.light.dispose();
  }

  // Only the brightest source needs a dynamic light, even in a large explosion.
  private illuminate(pos: Vec, color: number, intensity: number) {
    if (intensity <= this.light.intensity) return;
    this.light.color.setHex(color);
    this.light.intensity = intensity;
    this.light.position.copy(pos);
    this.light.position.y = Math.max(0.5, pos.y);
  }

  private stamp(
    id: string,
    pos: Vec,
    color: number,
    life: number,
    size: number,
    opts: {
      ground?: boolean;
      rise?: number;
      spin?: number;
      angle?: number;
      delay?: number;
      gain?: number;
      aspect?: number;
      grow?: number;
      path?: Path;
    } = {},
  ) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        color,
        map: mask(id),
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    );
    m.renderOrder = opts.ground ? 1 : 4;
    this.run(
      life,
      (k) => {
        m.position.copy(opts.path ? opts.path(k) : pos);
        m.position.y += (opts.rise ?? 0) * ease(k);
        if (opts.ground) m.rotation.set(-Math.PI / 2, 0, 0);
        else m.quaternion.copy(this.camera.quaternion);
        m.rotateZ((opts.angle ?? 0) + k * (opts.spin ?? 0));
        const width = size * (opts.grow !== undefined ? 1 + opts.grow * k : 0.45 + 0.55 * ease(Math.min(1, k * 2)));
        m.scale.set(width, width * (opts.aspect ?? 1), 1);
        m.material.opacity = (opts.gain ?? 1) * envelope(k);
      },
      m,
      opts.delay,
    );
  }

  private cloud(mode: 'fire' | 'ash' | 'vortex', path: Path, size: number, life: number, delay = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(), plumeMaterial(mode));
    m.renderOrder = mode === 'ash' ? 1 : 2;
    this.run(
      life,
      (k) => {
        m.position.copy(path(k));
        m.quaternion.copy(this.camera.quaternion);
        m.material.uniforms.phase.value = k;
        const scale =
          mode === 'vortex' ? Math.sin(Math.PI * k) ** 0.46 : mode === 'fire' ? 0.48 + 0.65 * ease(k) : 0.5 + k * 0.78;
        m.scale.setScalar(size * scale);
      },
      m,
      delay,
    );
  }

  // Sample both edges of a strip in world space so banks, turns and arcs are
  // still continuous during camera movement. The hot filament shades into a
  // soft coloured fringe, all in one draw call.
  private ribbon(
    color: number,
    life: number,
    width: number,
    point: (u: number, k: number) => Vec,
    fade: (k: number) => number = envelope,
    delay = 0,
    steps = 30,
  ) {
    const geo = new THREE.PlaneGeometry(1, 1, steps, 1);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    attr.setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(color) }, power: { value: 1 } },
      vertexShader: `varying vec2 coord;
        void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;
        uniform vec3 tint;
        uniform float power;
        void main(){
          float v=abs(coord.y*2.-1.);
          float f=sin(3.14159*coord.x);
          float line=exp(-v*v*112.);
          float glow=(1.-v)*(1.-v);
          gl_FragColor=vec4(mix(tint,vec3(1.),line*.76),power*(.63*glow+.67*line)*min(1.,f*5.));
          #include <colorspace_fragment>
        }`,
    });
    material.forceSinglePass = true;
    const m = new THREE.Mesh(geo, material);
    m.renderOrder = 3;
    const tangent = new V(),
      eye = new V();
    const path: Vec[] = [];
    this.run(
      life,
      (k) => {
        material.uniforms.power.value = fade(k);
        for (let i = 0; i <= steps; i++) path[i] = point(i / steps, k);
        for (let i = 0; i <= steps; i++) {
          const p = path[i];
          eye.subVectors(this.camera.position, p);
          tangent
            .subVectors(path[Math.min(steps, i + 1)], path[Math.max(0, i - 1)])
            .cross(eye)
            .normalize()
            .multiplyScalar(width * (0.2 + 0.8 * Math.sin((i * Math.PI) / steps) ** 0.45));
          attr.setXYZ(i, p.x + tangent.x, p.y + tangent.y, p.z + tangent.z);
          attr.setXYZ(i + steps + 1, p.x - tangent.x, p.y - tangent.y, p.z - tangent.z);
        }
        attr.needsUpdate = true;
      },
      m,
      delay,
    );
  }

  // Particles in the same burst share one instance buffer. Positions and sizes
  // are analytic functions of age so speed changes never alter their paths.
  private sparks(
    origin: Vec,
    color: number,
    count: number,
    range: number,
    life: number,
    mode: 'burst' | 'rise' | 'sink' | 'pull' | 'wake' = 'burst',
    delay = 0,
    wake?: Path,
  ) {
    const m = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshBasicMaterial({
        map: mask('spark'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      count,
    );
    m.renderOrder = 4;
    const seeds = Array.from({ length: count }, (_, i) => {
      m.setColorAt(i, new THREE.Color(color).lerp(new THREE.Color(0xffffff), Math.random() ** 4));
      const a = Math.random() * tau,
        r = range * (0.26 + Math.random() * 0.76);
      return {
        x: r * Math.sin(a),
        z: r * Math.cos(a),
        h: Math.random(),
        s: 0.055 + 0.165 * Math.random(),
        lag: Math.random() * 0.38,
      };
    });
    const dummy = new THREE.Object3D();
    this.run(
      life,
      (k) => {
        seeds.forEach(({ x, z, h, s, lag }, i) => {
          const f = clamp((k - lag) / (1 - lag)),
            r = mode === 'pull' ? (1 - f) ** 2 : ease(f);
          if (mode === 'burst') {
            dummy.position.set(x * r, (h * 1.9 - 0.28) * range * f - range * f * f, z * r).add(origin);
          } else if (mode === 'wake' && wake) {
            const age = lag * k;
            dummy.position.set(x * age, age * (h - 0.3) * range, z * age).add(wake(k - age));
          } else {
            const a = f * 3.2;
            const b = mode === 'pull' ? r : 1;
            dummy.position
              .set(
                (x * Math.cos(a) - z * Math.sin(a)) * b,
                mode === 'pull' ? (h - 0.5) * range * r : (mode === 'rise' ? f : 1 - f) * (1.25 + h),
                (z * Math.cos(a) + x * Math.sin(a)) * b,
              )
              .add(origin);
          }
          const size = dummy.position.y < 0.04 ? 0 : s * Math.sin(Math.PI * f) ** 0.6;
          dummy.scale.set(size, size * (mode === 'burst' ? 1.65 : 1), size);
          dummy.quaternion.copy(this.camera.quaternion);
          dummy.rotateZ(h * tau + f * 2);
          dummy.updateMatrix();
          m.setMatrixAt(i, dummy.matrix);
        });
        m.instanceMatrix.needsUpdate = true;
      },
      m,
      delay,
    );
  }

  bombard(at: Vec, broken: boolean, timber: boolean) {
    this.flash(at,0xffc98b,.74,.12);
    this.sparks(at,timber?0xffae53:0xffda96,broken?46:23,1.35,.42);
    for(let i=0;i<(broken?16:7);i++) {
      const a=i*2.4;
      const base=i<6 ? at : floor(at);
      const spread=broken ? 1.34 : .8;
      this.cloud('ash',k=>offset(base,spread*Math.cos(a)*ease(k),.12+k*(.55+.3*Math.cos(a*3)),
        spread*Math.sin(a)*ease(k)),broken?1.46:.88,broken ? .92 : .6,i<6?0:.19+i*.023);
    }
  }

  landing(at: Vec, size: number) {
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6;
      this.cloud(
        'ash',
        (k) => {
          const r = size * (0.11 + 0.46 * ease(k));
          return offset(at, r * Math.sin(a), size * (0.036 + 0.136 * k), r * Math.cos(a));
        },
        0.49 * size,
        0.42,
        0.014 * (i % 3),
      );
    }
  }

  private flash(at: Vec, color: number, size: number, life: number) {
    this.stamp('aura', at, color, life, size * 1.7, { gain: 0.54 });
    this.stamp('glint', at, color, life, size, { angle: 0.34, spin: -0.64, gain: 1.25 });
    this.stamp('glint', at, 0xfff8ec, life * 0.75, size * 1.65, { aspect: 0.12, angle: -0.12 });
    this.run(life, (k) => this.illuminate(at, color, size * 2.8 * (1 - k) ** 2));
  }

  charge(hand: () => Vec, color: number, life: number) {
    const pos = hand();
    this.run(life, (k) => {
      pos.copy(hand());
      this.illuminate(pos, color, 1.35 * k);
    });
    this.stamp('seal', pos, color, life + 0.15, 1.02, { spin: 1.18 });
    this.stamp('glint', pos, color, life + 0.22, 1.5, { spin: -1.07 });
    this.sparks(pos, color, 28, 0.94, life, 'pull');
  }

  // Bank the upward edge away from the viewer so it doesn't project onto
  // the downward edge at an oblique camera angle.
  private bank(from: Vec, to: Vec) {
    const axis = bearing(from, to).cross(up);
    return axis.dot(this.camera.position.clone().sub(from)) > 0 ? axis.negate() : axis;
  }

  // A stack looses a short, staggered volley. All paths converge at the
  // contact frame and the shafts follow their trajectory through the arc.
  piercingBolt(from: Vec, to: Vec) {
    const life = .23 + from.distanceTo(to) * .055;
    const path = (k: number) => between(from, to, k);
    const bolt = arrowArt(false);
    bolt.scale.setScalar(1.24);
    this.run(life, k => {
      bolt.position.copy(path(k));
      bolt.lookAt(path(k + .01));
      this.illuminate(bolt.position, 0xffbe56, 1.7);
    }, bolt);
    this.ribbon(0xffba48, life, .105, (u, k) => path(Math.max(0, k - (1 - u) * .29)), k => Math.min(1, k * 10));
    this.sparks(from, 0xffda82, 24, .5, life, 'wake', 0, path);
    return life;
  }

  private volley(from: Vec, to: Vec, count: number, magic: boolean) {
    const distance = from.distanceTo(to);
    const duration = 0.24 + distance * 0.04;
    const side = this.bank(from, to);
    for (let i = 0; i < count; i++) {
      const delay = i * 0.038;
      const lane = i === 0 ? 0 : i === 1 ? 1 : -1;
      const arc = Math.min(1.68, distance * (magic ? 0.096 : 0.15)) * (1 + lane * 0.23);
      const path = (k: number) => {
        const p = between(from, to, k);
        const lift = 4 * k * (1 - k);
        p.y += lift * arc;
        return p.addScaledVector(side, lift * lane * 0.19);
      };
      const life = duration - delay;
      const mesh = arrowArt(magic);
      this.run(
        life,
        (k) => {
          mesh.position.copy(path(k));
          mesh.lookAt(path(k + 0.003));
          mesh.rotateZ(4 * k);
          mesh.scale.setScalar(magic ? 1.14 : 0.91);
          if (magic) this.illuminate(mesh.position, arcane, 1.5);
        },
        mesh,
        delay,
      );
      const tail = magic ? 0.53 : 0.33;
      this.ribbon(
        magic ? arcane : 0xffcd74,
        life,
        magic ? 0.14 : 0.057,
        (u, k) => path(Math.max(0, k - (1 - u) * tail - 0.035)),
        (k) => Math.min(1, k * 9) * (magic ? 1 : 0.72),
        delay,
      );
      if (magic) {
        this.stamp('spark', from, arcane, life, 0.81, { path, spin: 3, gain: 1.28 });
        this.sparks(from, arcane, 38, 0.79, life, 'wake', 0, path);
        this.twist(path, life, arcane, 0.17);
      }
    }
    return duration;
  }

  private twist(path: Path, life: number, color: number, radius: number) {
    const side = bearing(path(0), path(1)).cross(up);
    for (const s of [-1, 1])
      this.ribbon(
        color,
        life,
        0.06,
        (u, k) => {
          const t = k * (0.38 + 0.62 * u),
            a = 22 * t - 6 * k;
          const r = s * radius * Math.sin(Math.PI * u);
          return path(t)
            .addScaledVector(side, r * Math.cos(a))
            .addScaledVector(up, r * Math.sin(a));
        },
        envelope,
        0,
        45,
      );
  }

  private comet(from: Vec, to: Vec, color: number, fire: boolean) {
    const d = from.distanceTo(to),
      life = 0.22 + d * 0.041;
    const path = (k: number) => {
      const p = between(from, to, k);
      p.y += Math.sin(k * Math.PI) * Math.min(d * 0.115, 1.27);
      return p;
    };
    this.ribbon(color, life, fire ? 0.29 : 0.128, (u, k) => path(k * (0.42 + 0.58 * u)));
    this.sparks(from, color, fire ? 72 : 42, fire ? 1.3 : 0.79, life, 'wake', 0, path);
    this.stamp('aura', from, color, life, fire ? 1.74 : 1.13, { path, gain: 0.74 });
    this.run(life, (k) => this.illuminate(path(k), color, fire ? 4 : 1.8));
    if (fire) {
      for (let i = 0; i < 8; i++) {
        this.cloud(i > 4 ? 'ash' : 'fire', (k) => path(k * (1 - i * 0.049)), 1.04 - i * 0.082, life);
      }
    } else {
      this.twist(path, life, color, 0.25);
      this.stamp('glint', from, color, life, 0.96, { path, spin: 3.4, gain: 1.65 });
    }
    return life;
  }

  // The crest of a travelling slash is perpendicular to its bearing. Trails
  // on the outer tips preserve the sense of motion as the crescent passes.
  private crescent(from: Vec, to: Vec, dark: boolean) {
    const color = dark ? infernal : radiant;
    const life = 0.22 + from.distanceTo(to) * 0.034;
    const dir = bearing(from, to),
      side = this.bank(from, to);
    const path = (k: number) => between(from, to, k).addScaledVector(up, 0.43 * Math.sin(Math.PI * k));
    const edge = (u: number, k: number, layer: number) => {
      const a = (u - 0.5) * 2.78;
      const r = Math.sin(a) * (0.66 + 0.21 * Math.sin(k * Math.PI));
      return path(k)
        .addScaledVector(dir, (Math.cos(a) - 1) * 0.91 - layer * 0.145)
        .addScaledVector(up, (dark ? 0.81 : 0.64) * r + layer * 0.065)
        .addScaledVector(side, (dark ? 0.59 : 0.77) * r + layer * 0.09);
    };
    for (let i = 0; i < 3; i++)
      this.ribbon(
        i === 0 ? color : dark ? 0xff2169 : 0xffef9f,
        life,
        i ? 0.071 : 0.235,
        (u, k) => edge(u, k, i),
        (k) => envelope(k) * (i ? 0.75 : 1.36),
      );
    if (dark) {
      for (let i = 0; i < 3; i++) this.cloud('fire', (k) => edge(0.22 + 0.28 * i, k, 1), 0.56, life);
    }
    for (const h of [0.11, 0.37, 0.62, 0.89])
      this.ribbon(
        color,
        life,
        0.072,
        (u, k) => edge(h, k * (0.5 + 0.5 * u), 0),
        (k) => envelope(k) * 0.81,
      );
    this.sparks(from, color, 61, 2.2, life, 'wake', 0, path);
    this.stamp('aura', from, color, life, 1.57, { path, gain: 0.51 });
    this.run(life, (k) => this.illuminate(path(k), color, 2.8));
    return life;
  }

  // The same stage is used for hero and troop attacks. Only the presentation
  // depends on the attacker. Damage still comes entirely from the combat log.
  attack(from: Vec, to: Vec, id: string, count = 1) {
    const hero = id === 'haven' || id === 'inferno';
    const color = id === 'inferno' ? infernal : id === 'succubus' ? 0xfa3eac : radiant;
    if (['archer','longbow','gremlin'].includes(id)) return this.volley(from, to, Math.min(3, Math.max(1, Math.ceil(count / 4))), false);
    return hero ? this.crescent(from, to, id === 'inferno') : this.comet(from, to, color, false);
  }

  impact(at: Vec, id: string, lucky = false) {
    const hero = id === 'haven' || id === 'inferno';
    const color = lucky
      ? 0xffdf51
      : id === 'inferno'
        ? infernal
        : id === 'succubus'
          ? 0xeb25ab
          : id === 'archer'
            ? 0xffcb82
            : radiant;
    this.flash(at, color, hero ? 1.54 : 1.03, 0.32);
    this.sparks(at, color, hero ? 54 : 24, hero ? 1.23 : 0.8, 0.52);
    if (hero) {
      this.slashes(at, color, id === 'inferno');
      this.cloud('ash', (k) => offset(at, 0, 0.5 * k, 0), 1.4, 0.51);
    }
  }

  private slashes(at: Vec, color: number, dark: boolean) {
    for (let i = 0; i < (dark ? 3 : 2); i++) {
      const angle = dark ? -0.79 + i * 0.11 : i ? -0.96 : 0.82;
      this.ribbon(
        color,
        0.343,
        0.134,
        (u, k) => {
          const r = 2.4 * (u - 0.5) * ease(Math.min(1, k * 3));
          const p = new V(r * Math.cos(angle), r * Math.sin(angle) + (dark ? (i - 1) * 0.26 : 0) + r * r * 0.16, 0.36);
          return p.applyQuaternion(this.camera.quaternion).add(at);
        },
        (k) => envelope(k) * 1.4,
        i * 0.049,
      );
    }
  }

  restore(at: Vec) {
    this.stamp('heal', at, 0x84fff3, .68, .78, {rise:.8});
    this.sparks(floor(at), 0x66ffd8, 24, .69, .83, 'rise');
  }

  rupture(at: Vec, delay: number) {
    this.cloud('ash', k=>offset(at,0,k*.7,0),1.3,.76,delay);
    this.stamp('glint',floor(at),0xff954a,.61,1.6,{ground:true,angle:Math.PI/2,aspect:.21,delay});
    for (let i=0;i<4;i++) {
      const shard=new THREE.Mesh(rockGeometry().clone(),BAKED_MATERIAL.clone());
      const lean=(i%2 ? 1:-1)*(.14+Math.random()*.36);
      const height=.8+Math.random()*.9;
      this.run(.77,k=>{
        const rise=Math.min(1,k*6);
        const fall=Math.max(0,(k-.3)/.7);
        shard.position.copy(offset(at,lean*k,.44*height*(rise-fall*fall),i*.26-.4));
        shard.rotation.set(.21*Math.sin(i),i,lean*(1-k));
        shard.scale.set(.34,height,.33).multiplyScalar(envelope(k));
      },shard,delay+i*.018);
    }
  }

  flare(at: Vec) {
    const delay = Math.random()*.07;
    this.cloud('fire', k => offset(at, 0, k*1.25, 0), 1.12, .58, delay);
    this.sparks(at, 0xffba42, 16, .85, .53);
    this.flash(at, 0xff7014, .95, .33);
  }

  // Branches share an exact joint with the main channel.
  lightning(at: Vec, from?: Vec) {
    const bolt = (a: Vec, b: Vec, width: number, delay: number, steps: number, branches: boolean) => {
      const path = Array.from({ length: steps + 1 }, (_, i) => {
        const f = i / steps;
        const p = between(a, b, f);
        if (i === 0 || i === steps) return p;
        const range = branches ? 0.31 : 0.128;
        return offset(
          p,
          range * (Math.sin(17 * f) + Math.random() * 1.51 - 0.78),
          0,
          range * (Math.cos(21 * f) + Math.random() * 1.6 - 0.8),
        );
      });
      const point = (u: number) => path[Math.round(u * steps)];
      this.ribbon(0x305aff, 0.34, width * 3.8, point, (k) => 0.41 * (1 - k), delay, steps);
      this.ribbon(
        0x92dfff,
        0.36,
        width,
        point,
        (k) => (1 - k) * (0.95 + 0.9 * Math.sin(5 * k * Math.PI) ** 2),
        delay,
        steps,
      );
      if (branches) {
        for (let j = 3; j < steps - 3; j += 6) {
          const root = path[j],
            s = Math.random() < 0.5 ? 1 : -1;
          bolt(
            root,
            offset(root, s * (0.38 + Math.random() * 0.83), -0.63 - Math.random() * 0.57, Math.random() * 1.1 - 0.55),
            width * 0.42,
            delay + 0.018,
            10,
            false,
          );
        }
      }
    };
    if (from) bolt(from, at, .084, 0, 28, true);
    else for (let j = 0; j < 2; j++) bolt(offset(at, j ? 0.32 : -0.34, 7.45, -0.23), at, j ? 0.076 : 0.102, j * 0.115, 53, true);
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6;
      bolt(at, offset(floor(at), Math.sin(a) * 0.88, 0, Math.cos(a) * 0.88), 0.063, 0.053, 10, false);
    }
    this.flash(at, arcane, 1.56, 0.414);
    this.sparks(at, 0x8addff, 55, 1.45, 0.59);
  }

  private explosion(at: Vec) {
    this.flash(at, 0xff8514, 2.85, 0.47);
    this.sparks(at, 0xff9527, 138, 2.19, 0.84);
    this.stamp('aura', floor(at), 0xff6412, 0.71, 4.1, { ground: true });
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const r = 0.43 + (i % 4) * 0.32;
      const delay = 0.02 + 0.03 * (i % 4);
      const plume = (k: number) => offset(at, r * ease(k) * Math.sin(a), 0.96 * k * k - 0.24, r * ease(k) * Math.cos(a));
      this.cloud('ash', (k) => plume(k).addScaledVector(up, k * 0.79), 1.8, 0.96, delay + 0.09);
      this.cloud('fire', plume, 1.68, 0.632, delay);
    }
    this.cloud('fire', (k) => offset(at, 0, k * 0.92, 0), 2.17, 0.54);
    // A rippling wave just above the terrain follows the blast.
    this.ribbon(
      0xff982d,
      0.51,
      0.147,
      (u, k) => {
        const a = u * tau,
          r = 0.2 + 1.87 * ease(k) + 0.045 * Math.sin(21 * a + k * 9);
        return offset(floor(at), r * Math.cos(a), 0.047, r * Math.sin(a));
      },
      envelope,
      0,
      85,
    );
  }

  private implode(at: Vec) {
    const life = 0.673;
    this.cloud('vortex', () => at, 2.85, life);
    this.sparks(at, 0xff56ab, 85, 2.21, life, 'pull');
    for (let i = 0; i < 6; i++) {
      this.ribbon(i % 2 ? 0xff3474 : 0xad5cff, life, 0.081, (u, k) => {
        const a = (i * tau) / 6 + 5 * k + 3 * u;
        const r = (0.2 + 1.82 * u) * (1 - k);
        return offset(at, Math.cos(a) * r, r * 0.39 * Math.sin(2 * a), Math.sin(a) * r);
      });
    }
    this.run(life, (k) => this.illuminate(at, 0xff2176, 2 * k));
    return life;
  }

  private blessing(at: Vec, spell: SpellDef) {
    const pos = floor(at),
      id = spell.id;
    const down = spell.kind === 'debuff';
    const color = id === 'slow' ? 0x76acff : id === 'curse' ? 0xc15aff : spell.color;
    const icon = offset(at, 0, 1.01, 0);
    this.stamp('seal', pos, color, 1.026, 1.94, { ground: true, spin: down ? -1.7 : 1.7, gain: 0.92 });
    this.stamp(id, icon, color, 0.56, 0.91, { rise: down ? -0.36 : 0.21, delay: 0.03, gain: 1.21 });
    this.stamp('aura', icon, color, 0.87, 1.52, { rise: down ? -0.43 : 0.26, gain: 0.42 });
    this.sparks(pos, color, 63, 0.75, 1.01, down ? 'sink' : 'rise');
    this.run(0.94, (k) => this.illuminate(at, color, 2.15 * envelope(k)));
    if (id === 'bless' || id === 'resurrect') {
      this.stamp('wings', icon, color, 0.97, id === 'resurrect' ? 3.04 : 2.24, { aspect: 0.68, rise: 0.25, gain: 0.74 });
      this.stamp('aura', at, color, 0.91, 1.13, { aspect: 4.15, gain: 0.6, rise: 0.46 });
    }
    if (id === 'stoneskin') {
      for (let i = 0; i < 9; i++) {
        const a = (i * tau) / 9;
        const shard = new THREE.Mesh(rockGeometry().clone(), BAKED_MATERIAL.clone());
        this.run(
          0.81,
          (k) => {
            const r = 0.64 - 0.31 * k;
            shard.position.copy(offset(pos, r * Math.cos(a), k * (0.86 + 0.22 * Math.sin(i)), r * Math.sin(a)));
            shard.rotation.set(k * 4, a, k * 3);
            shard.scale.set(1, 1.65, 0.72).multiplyScalar(0.46 * envelope(k));
          },
          shard,
          i * 0.017,
        );
      }
    } else if (id === 'curse') {
      for (let i = 0; i < 4; i++) {
        const a = (i * tau) / 4;
        this.cloud(
          'ash',
          (k) => offset(at, 0.41 * Math.sin(a + 4 * k), 0.81 - 1.2 * k, 0.41 * Math.cos(a + 4 * k)),
          1.21,
          0.84,
          i * 0.041,
        );
      }
    }
    const n = id === 'haste' ? 5 : 2;
    for (let i = 0; i < n; i++) {
      this.ribbon(
        color,
        0.87,
        id === 'haste' ? 0.046 : 0.079,
        (u, k) => {
          const v = clamp(k * 1.65 - 0.65 + 0.65 * u);
          const a = (i * tau) / n + v * (id === 'haste' ? 1.75 : 8.4);
          const r = 0.56 + 0.12 * Math.sin(Math.PI * v);
          return offset(pos, r * Math.cos(a), (down ? 1 - v : v) * (id === 'resurrect' ? 2.35 : 1.56), r * Math.sin(a));
        },
        envelope,
        i * 0.026,
      );
    }
  }

  /** Returns the time until impact, separate from the lingering effect. */
  spell(from: Vec, at: Vec, s: SpellDef) {
    if (s.id==='fault') {
      this.stamp('seal',floor(at),s.color,.63,1.9,{ground:true,spin:-.8});
      this.sparks(at,s.color,32,.95,.38,'pull');
      return .3;
    }
    if (s.id==='tide') {
      for (let i=0;i<3;i++) {
        this.stamp('seal',floor(at),s.color,.95,1.18,{ground:true,spin:.8,grow:3.5,delay:i*.14});
        this.stamp('aura',at,0x4dbdff,.73,2.6,{rise:.5,gain:.5,delay:i*.1});
      }
      return .54;
    }
    if (s.id === 'bolt' || s.id === 'chain') {
      this.stamp('seal', floor(at), arcane, 0.53, 1.59, { ground: true, spin: 0.94 });
      this.sparks(at, arcane, 23, 0.79, 0.2, 'pull');
      return 0.175;
    }
    if (s.id === 'meteor') return this.implode(at);
    if (s.id === 'sunburst') {
      this.stamp('seal', floor(at), s.color, .82, 3.6, {ground:true, spin:.64});
      return this.comet(from, at, s.color, true);
    }
    if (s.id === 'fireball') return this.comet(from, at, 0xff6514, true);
    if (s.id === 'arrow') return this.volley(from, at, 1, true);
    this.blessing(at, s);
    // Let the crest fade before the healing amount or status text rises.
    return 0.59;
  }

  spellImpact(at: Vec, id: string) {
    if (id === 'bolt') this.lightning(at);
    else if (id === 'fireball') this.explosion(at);
    else {
      const color = id === 'meteor' ? 0xff3996 : arcane;
      this.flash(at, color, id === 'meteor' ? 2.37 : 1.43, 0.4);
      this.sparks(at, color, 54, 1.14, 0.59);
      if (id === 'meteor') this.slashes(at, color, true);
    }
  }
}
