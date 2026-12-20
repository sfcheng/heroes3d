import { T_PORT, T_ROAD, T_STAIRS, T_WATER, T_LAVA, T_MOUNTAIN, type GameMap } from '../game/types';

import { field } from '../core/noise';

/** Bake the influence of the nearest shore, lava flow, cliff and luminous
 * outcrop into the underground half of the shared vertex buffer. */
export function caveLighting(map: GameMap, subdiv: number, climate: Float32Array) {
  const stride = map.w*subdiv+1;
  const mark = (x: number, z: number, channel: number, radius: number, power = 1) => {
    const r2 = radius*radius;
    for (let j=Math.max(map.w*subdiv,Math.ceil((z-radius)*subdiv)); j<=Math.min(map.h*subdiv,(z+radius)*subdiv); j++) {
      for (let i=Math.max(0,Math.ceil((x-radius)*subdiv)); i<=Math.min(stride-1,(x+radius)*subdiv); i++) {
        const d = (i/subdiv-x)**2+(j/subdiv-z)**2;
        if (d >= r2) continue;
        const k = (j*stride+i)*4+channel;
        climate[k] = Math.max(climate[k],power*(1-d/r2)**2);
      }
    }
  };
  if (map.levels===2) for (let i=map.w*map.w; i<map.terrain.length; i++) {
    const t = map.terrain[i], x=i%map.w+.5, z=Math.floor(i/map.w)+.5;
    if (t===T_WATER) mark(x,z,0,2.25);
    if (t===T_LAVA) mark(x,z,1,2.42);
    if (t===T_MOUNTAIN) mark(x,z,2,1.88);
    if (t===T_STAIRS) mark(x,z,3,1.84,.82);
  }
  return (x: number, z: number, radius: number, power: number) => mark(x,z,3,radius,power);
}

/** Paint a continuous road through the movement tiles. Each bend joins
 * adjacent half-segments with a quadratic curve, sharing their tangents. */
export function roadCoverage(map: GameMap, subdiv: number, gates: Set<number>) {
  const { w, h, terrain } = map;
  const stride = w*subdiv + 1;
  const coverage = new Float32Array(stride * (h*subdiv + 1));
  const stamp = (x: number, z: number) => {
    const radius = .38 + .12 * field(x*.87, z*.87);
    const margin = radius + .48;
    for (let j = Math.max(0, Math.ceil((z-margin)*subdiv)); j <= Math.min(h*subdiv, (z+margin)*subdiv); j++) {
      for (let i = Math.max(0, Math.ceil((x-margin)*subdiv)); i <= Math.min(w*subdiv, (x+margin)*subdiv); i++) {
        const d = Math.hypot(i/subdiv-x, j/subdiv-z);
        const k = j*stride+i;
        coverage[k] = Math.max(coverage[k], .5 + (radius-d)*1.25);
      }
    }
  };
  const isRoad = (x: number, z: number) => x >= 0 && x < w && z >= 0 && z < h && terrain[z*w+x] === T_ROAD;
  const point = (x: number, z: number) => {
    const fixed = terrain[z*w+x] !== T_ROAD || gates.has(z*w+x);
    // Keep straight stretches slightly sinuous, within the paved tiles.
    const shift = fixed ? 0 : .43;
    return [x+.5 + shift*(field(x*.38, z*.43)-.5), z+.5 + shift*(field(z*.41, x*.39+53)-.5)];
  };
  terrain.forEach((tile, k) => {
    if (tile !== T_ROAD) return;
    const x = k%w, z = Math.floor(k/w);
    const [cx, cz] = point(x,z);
    const links: number[][] = [];
    for (let dx=-1; dx<=1; dx++) for (let dz=-1; dz<=1; dz++) {
      if (!dx && !dz) continue;
      const nx = x+dx, nz = z+dz;
      if (nx<0 || nx>=w || nz<0 || nz>=h) continue;
      if (dx && dz && (isRoad(nx,z) || isRoad(x,nz))) continue;
      const other = terrain[nz*w+nx];
      const terminal = other === T_PORT || other === T_STAIRS;
      if (other !== T_ROAD && !terminal) continue;
      const [px, pz] = point(nx,nz);
      links.push(terminal ? [px,pz] : [(cx+px)/2,(cz+pz)/2]);
    }
    if (links.length === 2) {
      const [[ax,az],[bx,bz]] = links;
      for (let i=0; i<=10; i++) {
        const t=i/10, u=1-t;
        stamp(u*u*ax + 2*u*t*cx + t*t*bx, u*u*az + 2*u*t*cz + t*t*bz);
      }
    } else {
      stamp(cx,cz);
      for (const [px,pz] of links) for (let i=1; i<=6; i++) stamp(cx+(px-cx)*i/6, cz+(pz-cz)*i/6);
    }
  });
  return coverage;
}
