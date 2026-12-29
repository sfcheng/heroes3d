import { carveCaverns } from './caverns';
import { pick, rnd, rndInt, shuffle, type Rng } from '../core/util';
import { ARTIFACT_LIST } from '../data/heroes';
import { CREATURES } from '../data/creatures';
import type { GenResult, ObjSeed, Scenario } from './mapgen';
import { D_NONE, D_ROCK, D_STRUCT, D_TREE, T_ASH, T_GRASS, T_LAVA, T_MARSH,
  T_CAVERN, T_MOUNTAIN, T_PORT, T_ROAD, T_SAND, T_SNOW, T_STAIRS, T_WATER, type ResId } from './types';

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
  const deep: readonly number[] = 'underground' in scenario ? scenario.underground : [];
  if (id === 'sapphire') {
    outposts.splice(0,4,point(71,25),point(137,76),point(89,134),point(22,83));
  } else if (id === 'riftlands') {
    outposts.splice(0,4,point(78,35),point(110,66),point(66,108),point(33,78));
  } else if (id === 'tideglass') {
    outposts.splice(0, 4, point(64,16), point(108,66), point(64,111), point(19,61));
  } else if (id === 'meridian') {
    outposts.splice(0, 4, point(57,32), point(96,59), point(71,95), point(31,68));
  } else if (id === 'corsair') {
    // Stagger the trading islands around the central shipping lanes.
    outposts.splice(0, 4, point(57,15), point(111,56), point(71,112), point(16,72));
  } else if (id === 'ember') {
    outposts.splice(0, 4, point(64,35), point(100,60), point(64,94), point(27,67));
  } else if (id === 'sunken') {
    outposts.splice(0, 4, point(72,19), point(91,66), point(56,108), point(36,61));
  }
  if (id==='islands') {
    outposts[0].y-=8;
    outposts[1].x+=6;
    outposts[2].y+=7;
    outposts[3].x-=6;
  }
  const objects: ObjSeed[] = [];
  const frontier='frontier' in scenario;
  const freeCities:NonNullable<GenResult['freeCities']>=[];
  function set(x:number,y:number,t:number,height=0.19,d=0) {
    const i = at(x,y);
    terrain[i]=t; decor[i]=d; tileH[i]=Math.round(height*100)/100;
  }
  const phase = rnd(r)*6;
  const wave = (x:number,y:number) => Math.sin(x*.24+phase)*Math.cos(y*.17)+.48*Math.sin(y*.44+x*.34)+.26*Math.cos(x*.95-y*.69);
  const climates = id === 'tideglass' ? [T_SAND,T_SNOW,T_MARSH,T_GRASS] :
    id === 'riftlands' ? [T_ASH,T_SNOW,T_MARSH,T_SAND] :
    id === 'sapphire' ? [T_GRASS,T_MARSH,T_SNOW,T_SAND] :
    id === 'meridian' ? [T_ASH,T_GRASS,T_SNOW,T_MARSH] :
    id === 'ember' ? [T_ASH,T_SNOW,T_GRASS,T_SAND] :
    id === 'sunken' ? [T_MARSH,T_SNOW,T_SAND,T_GRASS] :
    id === 'frost' ? [T_ASH,T_SNOW,T_SNOW,T_SAND] :
    id === 'hollow' ? [T_MARSH,T_SAND,T_SNOW,T_ASH] : [T_GRASS,T_ASH,T_SNOW,T_MARSH];
  const islands = [...towns,centre,...outposts];
  const biomes = [...climates,T_ASH,T_SAND,T_MARSH,T_GRASS,T_SNOW];
  for (let y=2;y<w-2;y++) for (let x=2;x<w-2;x++) {
    let depth = -Infinity, region = 0;
    islands.forEach((p,k)=>{
      const radius = k<4 ? .171 : k===4 ? (id==='hollow' ? .096 : .119) : .077;
      const dx=x-p.x, dy=y-p.y;
      const stretch = k<4 && id !== 'islands' ? 1.27 : 1;
      let d = radius*w-Math.hypot(dx/(id==='frost'?stretch:1),dy/(id==='hollow'?stretch:1));
      if (deep.length) {
        const a = k * 1.9 + phase;
        const u = dx*Math.cos(a) + dy*Math.sin(a), v = dy*Math.cos(a) - dx*Math.sin(a);
        const size = k === 4 ? 15 : k < 4 ? (frontier?25:id === 'corsair' ? 16 : 21) : frontier?15:10;
        d = size - Math.hypot(u*.83, v*1.15) + 2.6*Math.sin(3*Math.atan2(v,u)+phase);
      }
      if (d>depth) { depth=d; region=k; }
    });
    // Two polar continents on Frostfire, western and eastern crescents on Hollow Crown.
    if(frontier) {
      // The Expanse has two island chains. In the fjords, two jagged
      // north-south ridges link the home valleys to the trading ports.
      const fjord=id==='riftlands';
      const u=fjord?y:x,v=fjord?x:y;
      const ridge=edge+7*Math.sin(u*.098+phase)+3*Math.cos(u*.24);
      const shelf=Math.min(u-12,w-u-12,(fjord?10:6)-Math.abs(Math.min(v,w-1-v)-ridge));
      if(shelf>depth) {
        depth=shelf;
        region=y<mid?(x<mid?2:1):(x<mid?0:3);
      }
    } else if (id === 'tideglass') {
      // Each home shore tapers into two narrow capes, shy of the prize islands.
      const a = Math.abs(x-mid), b = Math.abs(y-mid);
      const cape = Math.min(7-Math.abs(a+b-64),Math.min(a,b)-14);
      if (cape>depth) { depth=cape; region=y<mid ? (x<mid?2:1) : (x<mid?0:3); }
    } else if (id === 'meridian') {
      // A pair of winding coastal highways mirrors the underground fault.
      const spine = Math.min(y-13,w-y-14,8-Math.abs(Math.min(x,w-1-x)-20-6*Math.sin(y*.11)));
      if (spine>depth) { depth=spine; region=y<mid ? (x<mid?2:1) : (x<mid?0:3); }
    } else if (id === 'ember') {
      // Two hooked peninsulas facing across a navigable volcanic strait.
      const band = Math.min(y,w-1-y);
      const ridge = 23 + 12*Math.cos((x-mid)*.069) + 3*Math.sin(x*.15);
      const shelf = Math.min(x-10, w-11-x, 10-Math.abs(band-ridge));
      if (shelf>depth) { depth=shelf; region=y<mid ? (x<mid?2:1) : (x<mid?0:3); }
    } else if (id === 'sunken') {
      // A broken outer rim surrounds an inner sea and two stepping-stone islands.
      const angle = Math.atan2(y-mid,x-mid);
      const rim = Math.min(8-Math.abs(Math.hypot(x-mid,y-mid)-53-4*Math.sin(5*angle)), Math.abs(y-mid)-11);
      if (rim>depth) { depth=rim; region=y<mid ? (x<mid?2:1) : (x<mid?0:3); }
    } else if (levels===2 && !deep.length) {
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
      const upland=frontier && depth>3 && wave(x+45,y+21)+.55*Math.sin(x*.084-y*.11)>.48;
      const t = depth<1.2 && biome!==T_SNOW ? T_SAND : upland ?
        (biome===T_GRASS?T_MARSH:biome===T_SAND?T_ASH:biome===T_SNOW?T_GRASS:T_SAND) : biome;
      const brush = rnd(r)<(rise>.42 ? .39 : .05);
      set(x,y,t,.08+Math.min(depth,6)*.025+rise*.055,brush ? (t===T_ASH || t===T_SAND ? D_ROCK : D_TREE) : 0);
    }
  }

  if (levels===2) {
    carveCaverns(map,towns.map(p=>point(p.x,p.y+5)),outposts,id);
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
  towns.forEach((town,k)=>{
    const {x,y:surface} = town;
    const below = deep.includes(k);
    const y = below ? surface+w : surface;
    town.y = y;
    const sign=x<mid?1:-1;
    for(let dx=-6;dx<=6;dx++) for(let dy=-6;dy<=6;dy++) {
      if(Math.hypot(dx,dy)<=6.6) {
        set(x+dx,surface+dy,climates[k],.2);
        if (below) set(x+dx,y+dy,T_CAVERN,.2);
      }
    }
    for(let dx=-1;dx<=1;dx++) for(let dy=-2;dy<0;dy++) decor[at(x+dx,y+dy)]=D_STRUCT;
    // Follow the bay and skirt the ridge on the way to the pass. Mirror the
    // approaches so each seat gets the same road distance to its harbor.
    const inland = [0, 0, 0, -1, -1, 0, 0];
    const bay = [0, 0, 1, 1, 0];
    const spur = [0, 0, 0, 1, 1, 0];
    inland.forEach((dy,i) => set(x-sign*i, y+dy, T_ROAD));
    bay.forEach((dy,i) => set(x+sign*i, surface+dy, T_ROAD));
    spur.forEach((dx,i) => set(x+sign*dx, y+i, T_ROAD));
    if (below) spur.forEach((dx,i) => set(x+sign*dx, surface+i, T_ROAD));
    harbor(point(x+sign*5,surface),sign,Math.floor(.17*w));
    if(levels===2) {
      set(x,surface+5,T_STAIRS);
      set(x,surface+5+w,T_STAIRS);
    }
    // Bend two separate trails around the keep. Alternate the longer
    // expedition and the resource it leads to by coast and scenario.
    const flip=(scenario.seed+Math.floor(scenario.seed/7)+k)%2;
    for(const side of [-1,1]) {
      const res=(side<0)!==!!flip?'wood':'ore';
      const length=7+(scenario.seed+3*k+(side<0?3:0))%6;
      const bend=side<0?-sign:sign;
      let tx=x,ty=y;
      for(let j=4;j<=length;j++) {
        const drift=frontier && (k+side+1)%3===0 ? (j-4)*.53 : 0;
        tx=x+bend*(3+Math.round(drift+1.6*Math.sin((j-4)*.54+k)));
        ty=y+side*j;
        for(let dx=-1;dx<=1;dx++) {
          const i=at(tx+dx,ty);
          if([T_STAIRS,T_PORT,T_ROAD].includes(terrain[i])) continue;
          set(tx+dx,ty,dx===0 && j<length?T_ROAD:below?T_CAVERN:climates[k]);
        }
      }
      mine(tx,ty,res);
      const flank=tx+bend*2;
      if(terrain[at(flank,ty)]!==T_WATER) set(flank,ty,below?T_CAVERN:climates[k],.42,res==='wood'?D_TREE:D_ROCK);
    }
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
    const deepBeacon = id==='meridian' && (k===1 || k===3);
    guard(x+1,y,'beacons' in scenario && !deepBeacon ? 2750 : 1900);
    if ('beacons' in scenario) {
      const beacon = [0,4,2,3][k];
      if (deepBeacon) {
        // Keep the landing clear. Take a short detour for the lower beacon.
        for (let dx=-2;dx<=2;dx++) for (let dy=-2;dy<=2;dy++) set(x+dx,y+w+dy,T_CAVERN);
        objects.push({x,y:y+w,type:'beacon',beacon,owner:-1});
        guard(x+1,y+w,2750);
      } else {
        objects.push({x,y:y-1,type:'beacon',beacon,owner:-1});
      }
    }
    objects.push({x:x-2,y:y-2,type:'chest',amount:2000});
    if(levels===2) {
      set(x,y+3,T_STAIRS);
      set(x,y+w+3,T_STAIRS);
    }
  });
  // The volcanic island has two landings and a guarded gold seam.
  for(const sign of [-1,1]) {
    for(let dx=4;dx<=9;dx++) for(let dy=5;dy<=8;dy++) set(mid+dx*sign,mid+dy,T_ASH);
    harbor(point(mid+sign*9,mid+7),sign,deep.length ? 11 : 6);
  }
  for(let dx=-5;dx<=5;dx++) for(let dy=6;dy<=8;dy++) set(mid+dx,mid+dy,T_ASH);
  mine(mid,mid+7,'gold'); guard(mid,mid+6,5000);

  if (deep.length) {
    // Keep two deep-water lanes between the main islands and the caldera.
    // Each port's channel must reach open water, even beside a long peninsula.
    const channel = (x:number, y:number) => {
      for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++)
        set(x+dx,y+dy,T_WATER,-.45);
    };
    for (const side of [-1,1]) {
      for(let y=9; y<w-9; y++) {
        const bend=Math.round(1.6*Math.sin(y*.16+phase));
        channel(mid+side*18+bend,y);
      }
      for(let x=mid-20;x<=mid+20;x++)
        channel(x,mid+side*21+Math.round(1.6*Math.sin(x*.18+phase)));
    }
    for(const p of outposts) {
      const dir=p.x>mid?-1:1;
      const lane=mid+(p.x>mid?18:-18);
      if(Math.abs(p.y-mid)<15) {
        for(let x=p.x+dir*7;dir*(lane-x)>=-2;x+=dir) channel(x,p.y+3);
      } else {
        const x=p.x+dir*10, dy=p.y<mid?1:-1;
        for(let y=p.y+3;dy*(mid-y)>=18;y+=dy) channel(x,y);
      }
    }
    // A second prize below the volcano rewards commanders who contest the tunnels.
    const y = w + mid;
    for (let dx=-4; dx<=4; dx++) for (let dy=-3; dy<=3; dy++)
      if (Math.hypot(dx,dy)<4.2) set(mid+dx,y+dy,T_CAVERN);
    const creature = id === 'ember' ? 'pitfiend' : id === 'corsair' ? 'vampire' : 'dreadknight';
    objects.push({x:mid,y,type:'monster',creature,count:Math.ceil(7800*difficulty/CREATURES[creature].power)},
      {x:mid-1,y,type:'chest',amount:4000}, {x:mid+1,y,type:'artifact',artifact:pick(r,ARTIFACT_LIST).id});
    mine(mid,y+1,'gold');
    if ('beacons' in scenario) objects.push({x:mid,y:y-1,type:'beacon',beacon:1,owner:-1});
  }

  if(frontier) {
    const names=id==='sapphire'
      ? ['Pearlwatch','Reedhaven','Summerfall','Whitecap','Nightwell','Cinderdeep','Starvault','Duskmere']
      : ['Saltspire','Fenmarket','Briarhold','Coldwater','Ashkeep','Hollowgate','Red Quarry','Moonrift'];
    const factions=['academy','sylvan','haven','haven','necropolis','inferno','academy','necropolis'] as const;
    for(let k=0;k<8;k++) {
      const below=k>=4;
      const x=below?Math.round(w*(k===4||k===7 ? .33 : .67)):outposts[k].x;
      const y=below?w+Math.round(w*(k<6 ? .33 : .67)):outposts[k].y-6;
      freeCities.push({x,y,name:names[k],faction:factions[k]});
      const ground=below?T_CAVERN:biomes[k+5];
      for(let dy=-5;dy<=4;dy++) for(let dx=-5;dx<=5;dx++) {
        if(Math.hypot(dx,dy)>5.25) continue;
        const wall=Math.abs(dx)<=1 && dy<0 && dy>=-2;
        set(x+dx,y+dy,ground,.2,wall?D_STRUCT:0);
      }
      for(let j=0;j<=4;j++) set(x+Math.round(Math.sin(j*.8)),y+j,T_ROAD);
      mine(x+(k%2?4:-4),y-1,k%2?'wood':'ore');
    }
  }
  // Leave an open ring around every permanent site.
  const candidates:number[]=[];
  const walkable=(i:number)=>!decor[i] && ![T_WATER,T_LAVA,T_MOUNTAIN,T_STAIRS,T_PORT].includes(terrain[i]);
  for(let i=0;i<w*h;i++){
    const x=i%w,y=Math.floor(i/w);
    if(!walkable(i) || terrain[i]===T_ROAD || freeCities.some(p=>Math.hypot(x-p.x,y-p.y)<5)) continue;
    // Keep both the gate and its projected surface harbor clear.
    if(towns.some(p=>Math.hypot(x-p.x,y-p.y)<7 || Math.hypot(x-p.x,y-p.y%w)<7)) continue;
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
      else if((slot===3 || frontier && slot===9) && (frontier || arts.length)) {
        if(!arts.length) arts.push(...shuffle(r,[...ARTIFACT_LIST]));
        objects.push({x,y,type:'artifact',artifact:arts.pop()!.id});
      }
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
  // Wreckage along shipping lanes. Keep the entire approach clear of berths,
  // narrow straits and landing tiles, without consuming the scenario RNG.
  const ports=terrain.slice(0,w*w).flatMap((t,i)=>t===T_PORT?[point(i%w,Math.floor(i/w))]:[]);
  const wrecks:Point[]=[];
  for(const port of ports) {
    let best:Point|undefined, score=Infinity;
    for(let y=Math.max(3,port.y-14);y<=Math.min(w-4,port.y+14);y++)
      for(let x=Math.max(3,port.x-14);x<=Math.min(w-4,port.x+14);x++) {
        const distance=Math.hypot(x-port.x,y-port.y);
        const rank=Math.abs(distance-9)+Math.hypot(x-mid,y-mid)*.08;
        if(rank>=score || ports.some(p=>Math.hypot(x-p.x,y-p.y)<6) ||
          wrecks.some(p=>Math.hypot(x-p.x,y-p.y)<12)) continue;
        let open=true;
        for(let j=y-2;j<=y+2;j++) for(let i=x-2;i<=x+2;i++)
          if(terrain[at(i,j)]!==T_WATER || decor[at(i,j)]) open=false;
        if(open) { best=point(x,y); score=rank; }
      }
    if(best) {
      wrecks.push(best);
      objects.push({...best,type:'chest',amount:1500});
    }
  }
  return {map,towns,objects,freeCities};
}
