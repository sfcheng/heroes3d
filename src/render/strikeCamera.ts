import { MathUtils, Vector3 } from 'three';
import type { OrbitCam } from './engine';

interface Fighter {
  position: Vector3;
  height: number;
  size: number;
}

/** Cut to the strike immediately and return a callback to restore the player's view. */
export function strikeCamera(cam: OrbitCam, fighters: Fighter[], ranged: boolean, siege: boolean, nearby: Fighter[] = []) {
  const { yaw, pitch, dist } = cam;
  const origin = cam.target.clone();
  const [source, victim] = fighters;
  const direction = victim.position.clone().sub(source.position);
  // For a long shot, frame the impact zone with space for the incoming missile.
  const distant = ranged && direction.length() > 3;
  const subjects = distant ? fighters.slice(1) : fighters;
  const center = new Vector3();
  for (const f of subjects) center.add(f.position);
  center.divideScalar(subjects.length);
  if (distant && subjects.length === 1) center.addScaledVector(direction.normalize(), -.42);
  const height = Math.max(...subjects.map(f => f.height));
  center.y = height * .48;

  // Pick the nearer broadside so the attacker doesn't hide the defender.
  const angle = Math.atan2(-direction.z, direction.x) - yaw;
  const turn = MathUtils.clamp(Math.atan2(Math.sin(2 * angle), Math.cos(2 * angle)) / 2, -1.05, 1.05);
  const halfFov = Math.tan(MathUtils.degToRad(cam.camera.fov / 2));
  const sin = Math.sin(yaw + turn), cos = Math.cos(yaw + turn);
  // Rise above intervening stacks instead of looking into their backs.
  let tilt = siege ? .73 : .49;
  for (const other of nearby) for (const f of subjects) {
    const dx = other.position.x - f.position.x, dz = other.position.z - f.position.z;
    const ahead = dx * sin + dz * cos;
    if (ahead <= 0 || Math.abs(dx * cos - dz * sin) > other.size * .55) continue;
    const clearance = Math.atan2(other.height - f.height * .4, ahead - other.size * .25);
    tilt = Math.max(tilt, Math.min(1.1, clearance));
  }
  let distance = Math.max(3.9, height * 3.05);
  // Fit both footprints, including large creatures and multi-target bolts.
  for (const f of subjects) {
    const dx = f.position.x - center.x, dz = f.position.z - center.z;
    const radius = f.size === 2 ? 1.35 : .5;
    const width = Math.abs(dx * cos - dz * sin) + radius;
    const depth = dx * sin + dz * cos;
    const vertical = height / 2 * Math.cos(tilt) + (Math.abs(depth) + radius) * Math.sin(tilt);
    const near = depth * Math.cos(tilt) + height / 2 * Math.sin(tilt);
    distance = Math.max(distance, near + width / (halfFov * cam.camera.aspect * .82), near + vertical / (halfFov * .68));
  }

  function cut(target: Vector3, angle: number, elevation: number, distance: number) {
    cam.target.copy(target);
    cam.yaw = angle;
    cam.pitch = elevation;
    cam.dist = distance;
    cam.apply();
    // Sound and hit labels can project positions before the next render.
    cam.camera.updateMatrixWorld();
  }
  cut(center, yaw + turn, tilt, distance);
  return () => cut(origin, yaw, pitch, dist);
}
