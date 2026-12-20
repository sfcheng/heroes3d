import { carveCaverns } from './caverns';
import { pick, rnd, rndInt, shuffle, type Rng } from '../core/util';
import { ARTIFACT_LIST } from '../data/heroes';
import { CREATURES } from '../data/creatures';
import type { GenResult, ObjSeed, Scenario } from './mapgen';
import { D_NONE, D_ROCK, D_STRUCT, D_TREE, T_ASH, T_GRASS, T_LAVA, T_MARSH,
  T_MOUNTAIN, T_PORT, T_ROAD, T_SAND, T_SNOW, T_STAIRS, T_WATER, type ResId } from './types';

type Point = {x:number; y:number};

/** Ocean channels, starting bays and paired shafts are hand-placed. Coastlines and sites use the scenario seed. */
export function voyageMap(r: Rng, difficulty: number, scenario: Extract<Scenario, {levels:number}>): GenResult {
  const {size:w, levels, name, id} = scenario;
  const h = w*levels, mid = w/2, edge = Math.round(w*0.19), far = w-edge-1;
  const terrain = Array<number>(w*h).fill(T_WATER);
  const decor = Array<number>(w*h).fill(D_NONE);
  const tileH = Array<number>(w*h).fill(-0.45);
  const map = {w,h,levels,name,terrain,decor,tileH};
  const at = (x:number,y:number) => y*w+x;
  const point = (x:number,y:number) => ({x,y});
  const towns = [point(edge,far),point(far,edge),point(edge,edge),point(far,far)];
  const centre = point(mid,mid);
  const outposts = [point(mid,edge),point(far,mid),point(mid,far),point(edge,mid)];
  if (id==='islands') {
    outposts[0].y-=8;
    outposts[1].x+=6;
    outposts[2].y+=7;
    outposts[3].x-=6;
  }
  const objects: ObjSeed[] = [];
  function set(x:number,y:number,t:number,height=0.19,d=0) {
    const i = at(x,y);
    terrain[i]=t; decor[i]=d; tileH[i]=Math.round(height*100)/100;
  }
  const phase = rnd(r)*6;
  const wave = (x:number,y:number) => Math.sin(x*.24+phase)*Math.cos(y*.17)+.48*Math.sin(y*.44+x*.34)+.26*Math.cos(x*.95-y*.69);
  const climates = id === 'frost' ? [T_ASH,T_SNOW,T_SNOW,T_SAND] :
    id === 'hollow' ? [T_MARSH,T_SAND,T_SNOW,T_ASH] : [T_GRASS,T_ASH,T_SNOW,T_MARSH];
  const islands = [...towns,centre,...outposts];
  const biomes = [...climates,T_ASH,T_SAND,T_MARSH,T_GRASS,T_SNOW];
  for (let y=2;y<w-2;y++) for (let x=2;x<w-2;x++) {
    let depth = -Infinity, region = 0;
    islands.forEach((p,k)=>{
      const radius = k<4 ? .171 : k===4 ? (id==='hollow' ? .096 : .119) : .077;
      const dx=x-p.x, dy=y-p.y;
      const stretch = k<4 && id !== 'islands' ? 1.27 : 1;
      const d = radius*w-Math.hypot(dx/(id==='frost'?stretch:1),dy/(id==='hollow'?stretch:1));
      if (d>depth) { depth=d; region=k; }
    });
    // Two polar continents on Frostfire, western and eastern crescents on Hollow Crown.
    if (levels===2) {
      const a=id==='frost'?x:y, b=id==='frost'?y:x;
      const band = Math.min(b,w-1-b);
      const coast = edge - w*.1*Math.sin(Math.PI*(a-edge)/(far-edge));
      const bridge = Math.min(a-edge,far-a,w*.059-Math.abs(band-coast));
      if(bridge>depth) {
        depth=bridge;
        region=x<mid ? (y<mid ? 2 : 0) : (y<mid ? 1 : 3);
      }
    }
    depth += 2.18*wave(x,y) + rnd(r)*.9;
    if (depth<0) continue;
    const biome = biomes[region], rise=wave(y+19,x-6);
    const peak = Math.hypot(x-mid,y-mid);
    if (region===4 && peak<2.6) set(x,y,T_LAVA,1.17);
    else if (region===4 && peak<5.4) set(x,y,T_MOUNTAIN,2.4-peak*.24+rnd(r)*.55);
    else if (depth>4 && rise>1.21) set(x,y,biome===T_ASH ? T_LAVA : T_MOUNTAIN,biome===T_ASH ? 0.06 : 1.1+rnd(r)*1.4);
    else {
      const t = depth<1.2 && biome!==T_SNOW ? T_SAND : biome;
      const brush = rnd(r)<(rise>.42 ? .39 : .05);
      set(x,y,t,.08+Math.min(depth,6)*.025+rise*.055,brush ? (t===T_ASH || t===T_SAND ? D_ROCK : D_TREE) : 0);
    }
  }

  if (levels===2) {
    carveCaverns(map,towns.map(p=>point(p.x,p.y+5)),outposts,id==='frost');
  }

  // Reserve clear approaches on both sides of every harbor. The channel runs toward open sea.
  function harbor(p:Point,dir:number,length:number) {
    for(let k=0;k<=length;k++) {
      const x=p.x+dir*k;
      const bend=Math.round(1.9*Math.sin(k*.34)*Math.min(1,k/6));
      const width=1+Math.floor(k*.19+Math.sin(k*.5)**2);
      for(let dy=-width;dy<=width;dy++) set(x,p.y+dy+bend,k>0 ? T_WATER : T_SAND,k>0 ? -.45 : .1);
    }
    set(p.x,p.y,T_PORT,.08);
  }
  const rare:ResId[]=['gems','mercury','sulfur','crystal'];
  const mine=(x:number,y:number,res:ResId)=>objects.push({x,y,type:'mine',res,owner:-1});
  const guard=(x:number,y:number,budget:number)=>{
    const creature=pick(r,['archer','footman','griffin','golem','wolf']);
    objects.push({x,y,type:'monster',creature,count:Math.ceil(budget*difficulty/CREATURES[creature].power)});
  };
  towns.forEach(({x,y},k)=>{
    const sign=x<mid?1:-1;
    for(let dx=-6;dx<=6;dx++) for(let dy=-6;dy<=6;dy++) {
      if(Math.hypot(dx,dy)<=6.6) set(x+dx,y+dy,climates[k],.2);
    }
    for(let dx=-1;dx<=1;dx++) for(let dy=-2;dy<0;dy++) decor[at(x+dx,y+dy)]=D_STRUCT;
    // Follow the bay and skirt the ridge on the way to the pass. Mirror the
    // approaches so each seat gets the same road distance to its harbor.
    const inland = [0, 0, 0, -1, -1, 0, 0];
    const bay = [0, 0, 1, 1, 0];
    const spur = [0, 0, 0, 1, 1, 0];
    inland.forEach((dy,i) => set(x-sign*i, y+dy, T_ROAD));
    bay.forEach((dy,i) => set(x+sign*i, y+dy, T_ROAD));
    spur.forEach((dx,i) => set(x+sign*dx, y+i, T_ROAD));
    harbor(point(x+sign*5,y),sign,Math.floor(.17*w));
    if(levels===2) {
      set(x,y+5,T_STAIRS);
      set(x,y+5+w,T_STAIRS);
    }
    mine(x-4,y-3,'wood'); mine(x+3,y+3,'ore');
    objects.push({x:x-2,y:y+2,type:'chest',amount:1000},
      {x:x+2,y:y-3,type:'resource',res:'gold',amount:900},
      {x:x-3,y:y+4,type:'resource',res:'wood',amount:6});
    guard(x-sign*6,y,650);
  });
  outposts.forEach(({x,y},k)=>{
    for(let dx=-4;dx<=4;dx++) for(let dy=-4;dy<=4;dy++)
      if(Math.hypot(dx,dy)<=4.25) set(x+dx,y+dy,biomes[5+k]);
    const dir=x>mid?-1:1;
    harbor(point(x+dir*4,y+2),dir,Math.ceil(.07*w));
    mine(x,y,rare[k]);
    guard(x+1,y,1900);
    objects.push({x:x-2,y:y-2,type:'chest',amount:2000});
    if(levels===2) {
      set(x,y+3,T_STAIRS);
      set(x,y+w+3,T_STAIRS);
    }
  });
  // The volcanic island has two landings and a guarded gold seam.
  for(const sign of [-1,1]) {
    for(let dx=4;dx<=9;dx++) for(let dy=5;dy<=8;dy++) set(mid+dx*sign,mid+dy,T_ASH);
    harbor(point(mid+sign*9,mid+7),sign,6);
  }
  for(let dx=-5;dx<=5;dx++) for(let dy=6;dy<=8;dy++) set(mid+dx,mid+dy,T_ASH);
  mine(mid,mid+7,'gold'); guard(mid,mid+6,5000);

  // Leave an open ring around every permanent site.
  const candidates:number[]=[];
  const walkable=(i:number)=>!decor[i] && ![T_WATER,T_LAVA,T_MOUNTAIN,T_STAIRS,T_PORT].includes(terrain[i]);
  for(let i=0;i<w*h;i++){
    const x=i%w,y=Math.floor(i/w);
    if(!walkable(i) || terrain[i]===T_ROAD || towns.some(p=>Math.hypot(x-p.x,y-p.y)<7)) continue;
    if([-w-1,-w,-w+1,-1,1,w-1,w,w+1].every(d=>walkable(i+d))) candidates.push(i);
  }
  const arts=shuffle(r,[...ARTIFACT_LIST]);
  for(const layer of [0,1].slice(0,levels)) {
    const sites=shuffle(r,candidates.filter(i=>Math.floor(i/(w*w))===layer));
    let n=0;
    for(const i of sites) {
      if(n>=w*(layer ? .8 : 1.12)) break;
      const x=i%w,y=Math.floor(i/w);
      if(objects.some(o=>Math.hypot(x-o.x,y-o.y)<3.5)) continue;
      const slot=n++%16;
      if(slot===0) mine(x,y,'gold');
      else if(slot===1 || slot===2) mine(x,y,pick(r,rare));
      else if(slot===3 && arts.length) objects.push({x,y,type:'artifact',artifact:arts.pop()!.id});
      else if(slot===4) objects.push({x,y,type:'learnStone'});
      else if(slot===5) objects.push({x,y,type:'statStone',stat:pick(r,['atk','def','sp','kn'] as const)});
      else if(slot===6) objects.push({x,y,type:'well'});
      else if(slot===7) objects.push({x,y,type:'windmill',week:-1});
      else if(slot<=10) objects.push({x,y,type:'chest',amount:rndInt(r,2,4)*500});
      else {
        const res=pick<ResId>(r,['wood','ore','gold',...rare]);
        objects.push({x,y,type:'resource',res,amount:res==='gold'?1000:6});
      }
      if(slot<=3 || slot===9) guard(x+1,y,layer ? 4200 : 2200);
    }
  }
  return {map,towns,objects};
}
