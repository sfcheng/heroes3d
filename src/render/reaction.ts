import * as THREE from 'three';
import type { ModelSpec } from '../data/creatures';

const V = THREE.Vector3;
const Q = THREE.Quaternion;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
function ramp(t: number, start: number, end: number) {
  const u = clamp((t - start) / (end - start));
  return u * u * (3 - 2 * u);
}

// Fast compression and a softer, longer release. Separate clocks give distal
// joints time to catch up with the pelvis and shoulders.
function pulse(t: number, start: number, peak: number, end: number) {
  return ramp(t, start, peak) * (1 - ramp(t, peak, end));
}

class Pose {
  position = new V();
  rotation = new Q();
  scale = new V();
  constructor(readonly joint: THREE.Object3D) {
    this.save();
  }
  save() {
    this.position.copy(this.joint.position);
    this.rotation.copy(this.joint.quaternion);
    this.scale.copy(this.joint.scale);
  }
  blend(amount: number) {
    this.joint.position.lerp(this.position, amount);
    this.joint.quaternion.slerp(this.rotation, amount);
    this.joint.scale.lerp(this.scale, amount);
  }
}

/** Short additive layer on the ordinary rig. Root, facing and tile remain
 * owned by combat. All time values are in game seconds, independent of FPS. */
export class Reaction {
  private readonly start: Pose[];
  private base: Pose[] = [];
  private age = 0;
  private interrupted = 0;
  private readonly sign: number;
  private readonly direction: THREE.Vector3;
  private readonly force: number;
  private readonly stone: boolean;
  private readonly variant: number;
  readonly contact: number;
  readonly duration: number;

  constructor(
    private model: THREE.Group,
    private p: Record<string, THREE.Object3D>,
    private spec: ModelSpec,
    private shadow: THREE.Mesh | undefined,
    private flyer: boolean,
    readonly fatal: boolean,
    incoming: THREE.Vector3,
    strength: number,
    variant: number,
  ) {
    this.start = [model, ...Object.values(p), ...(shadow ? [shadow] : [])].map((o) => new Pose(o));
    this.stone = spec.kind === 'biped' && spec.head === 'bare';
    const weight = this.stone ? 1.55 : spec.scale * (spec.kind === 'quad' ? 1.1 : 1);
    this.force = THREE.MathUtils.clamp(strength / Math.sqrt(weight), 0.52, 1.33);
    this.variant = variant;
    this.direction = incoming.clone().normalize();
    const x = this.direction.x;
    this.sign = Math.abs(x) > 0.23 ? Math.sign(x) : variant < 0.5 ? -1 : 1;
    this.contact = 0.61 + 0.093 * (weight - 1) + (flyer ? 0.083 : 0) + 0.066 * variant;
    this.duration = fatal ? this.contact + 0.29 : 0.47 + 0.05 * variant;
  }

  // Restore the underlying locomotion before sampling the next frame. This
  // also lets an immediate retaliation blend out of recoil instead of popping.
  reset() {
    for (const pose of this.base) pose.blend(1);
  }

  update(dt: number, interrupted: boolean) {
    this.age += dt;
    if (interrupted) this.interrupted += dt;
    if (!this.fatal && (this.age >= this.duration || this.interrupted >= 0.13)) return false;
    if (!this.base.length) this.base = this.start.map((pose) => new Pose(pose.joint));
    else for (const pose of this.base) pose.save();
    this.animate();
    const blendIn = 1 - ramp(this.age, 0, 0.082);
    if (blendIn > 0) for (const pose of this.start) pose.blend(blendIn);
    const blendOut = ramp(this.interrupted, 0, 0.13);
    if (blendOut > 0) for (const pose of this.base) pose.blend(blendOut);
    return true;
  }

  // Compute support heights in the root's local space. Only load-bearing
  // points contribute, so a long tail or a dropped staff cannot lift the body.
  private support(name: string, y = 0, z = 0, radius = 0) {
    const point = new V(0, y, z);
    let part: THREE.Object3D | null = this.p[name];
    while (part) {
      point.multiply(part.scale).applyQuaternion(part.quaternion).add(part.position);
      if (part === this.model) break;
      part = part.parent;
    }
    return point.y / this.spec.scale - radius;
  }

  private animate() {
    const { model, p, spec, sign, force, variant, direction, contact } = this;
    const t = this.age,
      quad = spec.kind === 'quad';
    const down = Math.max(0, -direction.y);
    const scale = spec.scale;
    const hit = force * (pulse(t, 0, 0.088, 0.28) - 0.22 * pulse(t, 0.18, 0.3, 0.45));
    const lag = force * pulse(t, 0.038, 0.145, 0.371);
    const brace = force * pulse(t, 0.059, 0.193, this.duration);
    const u = this.fatal ? clamp(t / contact) : 0;
    const landing = t - contact;
    const settle = this.fatal ? ramp(landing, 0, 0.26) : 0;
    const rebound =
      this.fatal && landing > 0 && landing < 0.19 ? Math.max(0, Math.sin(landing * 34)) * Math.exp(-landing * 13) : 0;
    const buckle = ramp(u, 0.19, 0.77);
    // Accelerating fall, stopped by contact, with one small secondary bounce.
    const f = clamp((u - 0.28) / 0.72);
    const fall = f * f * (1.6 - 0.6 * f);
    const weight = this.stone ? 0.46 : 1;
    const kick = hit * weight;
    const tilt = fall - 0.103 * rebound;
    const turn = sign * (0.31 + 0.39 * variant);
    const step = brace * (0.61 + 0.39 * variant);
    const shift = this.fatal ? ramp(u, 0.06, 0.81) : 0;
    const hip = p.torso.position.y;
    const upright = model.position.y;
    const hover = this.flyer ? upright * (1 - ramp(u, 0.17, 0.73)) : 0;
    const sideways = direction.x;
    const forward = direction.z;
    model.position.set(0, 0, 0);
    const rotate = new Q();
    let low = Infinity;

    if (!quad) {
      const forwardFall = forward > 0.18 || (Math.abs(forward) < 0.28 ? variant > 0.5 : variant < 0.24 && !spec.robe);
      const pitch = forwardFall ? 1 : -1;
      const yaw = pitch * sign * (0.22 + Math.abs(sideways) * 0.78 + 0.24 * variant) * buckle;
      rotate.setFromEuler(new THREE.Euler(pitch * 1.51 * tilt, yaw, 0, 'YXZ'));
      model.quaternion.copy(rotate);
      const fold = pulse(u, 0.22, 0.62, 1);
      const spine = p.torso.rotation;
      spine.x += forward * kick * 0.41 + 0.26 * brace + 0.41 * fold + pitch * 0.059 * fall;
      spine.z -= sideways * kick * 0.36 + turn * (lag * 0.18 + fold * 0.45);
      spine.y += turn * (hit * 0.58 + fold * 0.43 + fall * 0.18);
      p.head.rotation.x += forward * 0.38 * lag + 0.22 * brace + 0.27 * fold + 0.16 * fall - 0.24 * rebound;
      p.head.rotation.y += turn * (0.53 * lag + 0.44 * fall + 0.21 * settle);
      p.head.rotation.z += sign * (0.18 * lag + 0.14 * fall);
      for (const s of [-1, 1]) {
        const id = s > 0 ? 'L' : 'R',
          lead = s === sign;
        const arm = p['arm' + id],
          elbow = p['elbow' + id];
        const flail = pulse(u, lead ? 0.18 : 0.28, lead ? 0.48 : 0.62, 1);
        const catchUp = ramp(u, lead ? 0.46 : 0.54, 1);
        const spread = (lead ? 0.99 : 0.66) * flail + ((forwardFall ? 1.03 : 0.55) + 0.18 * s * sign) * fall;
        arm.rotation.x += 0.46 * kick - (lead ? 0.85 : 0.43) * lag - 0.3 * brace;
        arm.rotation.z += s * (0.36 * lag + spread - 0.09 * rebound);
        // In profile a bracing hand reaches before the chest. The opposite
        // arm lags, then drops with the shoulder.
        if (forwardFall) arm.rotation.x -= 0.63 * flail;
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, forwardFall ? 0.36 : 0.1, catchUp);
        elbow.rotation.x -= (lead ? 0.91 : 0.56) * brace + 0.47 * flail + 0.34 * fall - 0.23 * settle;
        if (!p['leg' + id]) continue;
        const leg = p['leg' + id],
          knee = p['knee' + id],
          foot = p['foot' + id];
        const bend =
          step * (lead ? 0.91 : 0.64) +
          (lead ? 1.66 : 1.32) * pulse(u, lead ? 0.18 : 0.29, 0.65, 1) +
          (lead ? 0.67 : 0.33) * fall;
        leg.rotation.x -= bend * 0.56 - forward * hit * (lead ? 0.17 : 0.078);
        leg.rotation.z += s * (0.11 * step + 0.16 * buckle) - sideways * hit * 0.105;
        knee.rotation.x += bend;
        foot.rotation.x -= bend * 0.42 - 0.16 * fall;
        low = Math.min(
          low,
          this.support('foot' + id, -0.056, 0.09),
          this.support('foot' + id, -0.056, -0.044),
          this.support('knee' + id, 0, 0, 0.055),
        );
      }
      if (p.grip && (spec.weapon === 'sword' || spec.weapon === 'whip')) {
        p.grip.rotation.y -= 1.52 * (ramp(u, 0.62, 1) - 0.1 * rebound);
      }
      if (p.robe) {
        // Let the hem support the weight early, then flatten under the hips.
        p.robe.scale.z *= 1 - 0.52 * buckle;
        low = Math.min(low, this.support('robe', 0.01, forwardFall ? 0.21 : -0.28));
      }
      if (p.cape && !forwardFall) {
        p.cape.scale.z *= 1 - 0.66 * ramp(u, 0.58, 1);
      }
      low = Math.min(
        low,
        this.support('torso', 0, 0, 0.133),
        this.support('torso', 0.327, 0, 0.133),
        this.support('head', 0, 0, 0.111),
      );
    } else {
      // Forelegs give first, then the hindquarters. The spine banks about its
      // long axis while the neck and (if present) rider follow independently.
      const strike = force * pulse(t, 0.015, 0.118, 0.38);
      const dive = pulse(u, 0.23, 0.68, 1);
      const roll = -sign * (1.43 * tilt + 0.11 * buckle);
      rotate.setFromEuler(new THREE.Euler(0.26 * dive + 0.083 * brace, turn * 0.21 * buckle, roll, 'YZX'));
      model.quaternion.copy(rotate);
      p.torso.rotation.y += turn * 0.28 * hit;
      p.head.rotation.x += forward * 0.65 * kick + 0.49 * brace + 0.7 * dive + 0.39 * fall - 0.13 * rebound;
      p.head.rotation.y += sideways * 0.42 * strike + sign * (0.21 * lag + 0.09 * fall + 0.1 * settle);
      p.head.rotation.z += sign * (0.18 * lag + 0.28 * buckle);
      p.tail.rotation.x += 0.48 * lag + 0.32 * dive;
      p.tail.rotation.y += sign * (0.51 * brace + 0.27 * dive);
      // The dragon's tail curves to one side. Roll that curve onto the
      // ground behind the hips, letting the tip follow a beat after impact.
      const dragon = spec.head === 'dragon';
      const trail = ramp(t / contact, 0.52, 1.23) * buckle;
      if (dragon) p.tail.rotation.z += 1.52 * trail;
      p.tail.rotation.y = THREE.MathUtils.lerp(p.tail.rotation.y, (dragon ? 0.07 : 0) - sign * 0.07, trail);
      for (const front of [true, false])
        for (const s of [-1, 1]) {
          const id = (front ? 'F' : 'B') + (s > 0 ? 'L' : 'R');
          const leg = p['leg' + id],
            knee = p['hock' + id];
          const close = s === sign;
          const phase = front ? 0.21 : 0.38;
          const bend =
            (front ? 1 : -1) *
            ((front ? 0.76 : 0.48) * step +
              (close ? 1.77 : 1.42) * pulse(u, phase, phase + 0.34, 1) +
              (close ? 0.68 : 1.06) * fall);
          leg.rotation.x -= bend * 0.47 + forward * hit * 0.19;
          leg.rotation.z += s * (0.13 * buckle + 0.12 * step);
          knee.rotation.x += bend;
          low = Math.min(
            low,
            this.support('hock' + id, -leg.position.y * 0.44, 0.052, 0.012),
            this.support('hock' + id, 0, 0, 0.045),
          );
        }
      for (const z of [-0.27, 0.27])
        low = Math.min(low, this.support('torso', 0.15, z, spec.head === 'dragon' ? 0.227 : 0.178));
      if (p.riderTorso) {
        p.riderTorso.rotation.x += 0.39 * lag + 0.7 * dive + 0.58 * buckle;
        p.riderTorso.rotation.z += sign * (0.47 * brace + 0.21 * fall);
        p.riderHead.rotation.x += 0.27 * brace + 0.31 * fall;
        p.riderArm.rotation.x -= 0.8 * lag + 0.47 * buckle;
        p.riderArmL.rotation.z += 0.53 * brace + (sign > 0 ? -0.36 : 0.89) * fall;
      }
    }

    const pivot = new V(0, hip * scale, 0).applyQuaternion(rotate);
    const travel = (0.053 * hit + 0.081 * brace + 0.175 * shift) * scale;
    model.position.x = sideways * travel + sign * 0.058 * shift * scale - pivot.x;
    model.position.z = forward * travel - pivot.z;
    const floorWeight = this.fatal ? ramp(u, 0.04, 0.26) : ramp(t, 0, 0.11) * (1 - ramp(t, 0.31, this.duration));
    const dip = down * brace * 0.046;
    const lift = 0.066 * rebound * weight;
    model.position.y = THREE.MathUtils.lerp(upright, hover + scale * (-low + lift - dip), floorWeight);
    if (this.flyer) model.position.y += 0.077 * hit - 0.068 * brace;
    if (this.shadow) {
      this.shadow.position.x = model.position.x + pivot.x;
      this.shadow.position.z = model.position.z + pivot.z;
      this.shadow.scale.x *= 1 + (quad ? 0.73 : 0.22) * buckle;
      this.shadow.scale.y *= 1 + (quad ? 0.12 : 0.92) * buckle;
    }

    if (p.wingL) {
      for (const side of [-1, 1]) {
        const wing = side > 0 ? p.wingL : p.wingR;
        wing.rotation.z += side * (0.72 * lag - 0.52 * brace + 0.45 * pulse(u, 0.22, 0.53, 0.86));
        wing.rotation.y += side * 0.24 * brace;
        if (this.fatal) {
          // Spread the primaries along the ground as the body rolls under them.
          const invParent = rotate.clone().multiply(p.torso.quaternion).invert();
          const height = this.support(side > 0 ? 'wingL' : 'wingR');
          const webbed = spec.wings?.type === 'bat';
          const bank = side * THREE.MathUtils.clamp(((webbed ? 0.45 : 0.14) - height) * 0.83, -0.5, 0.41);
          const flat = new Q().setFromEuler(new THREE.Euler(webbed ? -1.84 : -1.46, side * 0.26 + turn * 0.19, bank, 'ZYX'));
          const lift = Math.max(0, (webbed ? 0.18 : 0.15) - height) * ramp(u, 0.6, 1);
          wing.position.add(new V(0, lift, 0).applyQuaternion(invParent));
          wing.quaternion.slerp(invParent.multiply(flat), ramp(u, 0.48, 1));
        }
      }
    }
  }
}
