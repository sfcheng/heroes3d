import { generateMap, type Scenario } from '../game/mapgen';
import { D_TREE, PLAYER_COLORS, T_DIRT, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER } from '../game/types';
import { h, hex } from './dom';
import { T_PORT, T_STAIRS, terrainInk } from '../game/types';

const previews = new Map<string, HTMLCanvasElement>();

/** Draw the actual seeded geography, without revealing pickups or guards. */
export function mapPreview(scenario: Scenario, underground = false) {
  const key = scenario.id + (underground ? '-below' : '');
  const existing = previews.get(key);
  if (existing) return existing;
  const { map, towns, objects } = generateMap({ s: scenario.seed }, 1, scenario);
  const { w } = map;
  const offset = underground ? w*w : 0;
  const layer = (values: number[]) => values.slice(offset,offset+w*w);
  const terrain = layer(map.terrain), decor = layer(map.decor), tileH = layer(map.tileH);
  const scale = 6;
  const canvas = h('canvas');
  canvas.width = canvas.height = w * scale;
  canvas.dataset.rivals = String(towns.length - 1);
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  const sea = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w * 0.65);
  sea.addColorStop(0, '#328390');
  sea.addColorStop(1, '#102a42');
  c.fillStyle = sea;
  c.fillRect(0, 0, w, w);

  // Feather the coastline, then paint the relief from north to south.
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] === T_WATER) continue;
    c.fillStyle = '#70d1bf22';
    c.beginPath();
    c.arc(i % w + 0.5, Math.floor(i / w) + 0.5, 1.75, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < terrain.length; i++) {
    const t = terrain[i];
    if (t === T_WATER) continue;
    const x = i % w, y = Math.floor(i / w);
    const shade = Math.floor(12 * (tileH[i] - 0.2) + 3 * Math.sin(i * 32));
    c.fillStyle = underground && t === T_MOUNTAIN ? '#191625' : t === T_MOUNTAIN ? '#847966' : t === T_SAND ? '#daba76'
      : t >= 6 ? terrainInk[t] : t === T_DIRT ? '#a28a54' : decor[i] === D_TREE ? '#386446' : 'hsl(82,35%,' + (42 + shade) + '%)';
    c.beginPath();
    c.arc(x+.5,y+.5,.79+.09*Math.sin(i*53),0,Math.PI*2);
    c.fill();
  }

  const triangle = (x: number, y: number, radius: number, height: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x - radius, y);
    c.lineTo(x, y - height);
    c.lineTo(x + radius, y);
    c.fill();
  };
  for (let i = 0; i < terrain.length; i++) {
    const x = i % w + 0.5 + .26*Math.sin(i*19), y = Math.floor(i / w) + 0.8 + .22*Math.cos(i*13);
    if (terrain[i] === T_MOUNTAIN && !underground) {
      const peak = Math.min(3, tileH[i] * 1.22);
      triangle(x, y, 1.05, peak, '#534e49');
      triangle(x - 0.2, y - 0.1, 0.66, peak - 0.14, '#b6a88e');
      if (peak > 1.7) triangle(x, y - peak * 0.66, 0.37, peak * 0.34, '#fff0d1');
    } else if (decor[i] === D_TREE) {
      triangle(x, y, 0.76, 1.61, '#123f32');
      triangle(x - 0.08, y - 0.46, 0.48, 1.24, '#286343');
    }
  }
  // Trace connected roads in a single pass per stroke so the joints disappear.
  c.lineCap='round';
  for (const [width, color] of [[1.06, '#684225'], [.58, '#ffe3a6']] as const) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.beginPath();
    terrain.forEach((t, i) => {
      if (t !== T_ROAD) return;
      for (const d of [1,w,w-1,w+1]) {
        const j=i+d;
        if (terrain[j]!==T_ROAD || Math.abs(j%w-i%w)>1) continue;
        c.moveTo(i%w+.5,Math.floor(i/w)+.5);
        c.lineTo(j%w+.5,Math.floor(j/w)+.5);
      }
    });
    c.stroke();
  }
  terrain.forEach((t,i) => {
    if (t!==T_PORT && t!==T_STAIRS) return;
    c.fillStyle = terrainInk[t];
    c.fillRect(i%w-1,Math.floor(i/w)-1,3,3);
  });
  towns.forEach(({ x, y }, i) => {
    if ((y >= w) !== underground) return;
    c.save();
    c.translate(x + 0.5, y % w - 0.5);
    c.scale(w / 48, w / 48);
    c.fillStyle = hex(PLAYER_COLORS[i]);
    c.strokeStyle = '#ffe29d';
    c.lineWidth = 0.38;
    c.shadowColor = '#000';
    c.shadowBlur = 6;
    c.beginPath();
    c.arc(0, 0, 2.58, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = '#ffefcc';
    c.fillRect(-1.32, -0.56, 2.64, 1.56);
    for (const x of [-1.32, -0.32, 0.68]) c.fillRect(x, -1.22, 0.64, 0.79);
    c.fillStyle = '#281e1a';
    c.fillRect(-0.29, 0.14, 0.58, 0.88);
    c.restore();
  });
  previews.set(key, canvas);
  for (const o of objects) if (o.type === 'beacon') {
    paintBeacon(c, o.x+.5, o.y+.5, w/32, '#ffcf62');
  }
  return canvas;
}

export function paintBeacon(c: CanvasRenderingContext2D, x:number, y:number, r:number, color:string) {
  c.save();
  c.translate(x,y);
  c.scale(r,r);
  c.rotate(Math.PI/4);
  c.fillStyle=color;
  c.fillRect(-.8,-.8,1.6,1.6);
  c.strokeStyle='#24142a';
  c.lineWidth=.56;
  c.strokeRect(-.8,-.8,1.6,1.6);
  c.strokeStyle='#fff2b5';
  c.lineWidth=.23;
  c.strokeRect(-.8,-.8,1.6,1.6);
  c.restore();
}
