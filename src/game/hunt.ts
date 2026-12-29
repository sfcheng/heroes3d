import { flood } from './path';
import { levelAt, T_WATER, type GameState, type Hero, type MapObj } from './types';

export const prizeLabel = {
  1: '+6 Wood · +6 Ore',
  2: '+2 of each rare resource',
  3: '+1 Attack · +1 Defense',
};

export function awardPrize(s:GameState,hero:Hero,stage:keyof typeof prizeLabel) {
  const res=s.players[hero.owner].res;
  if(stage===1) { res.wood+=6; res.ore+=6; }
  if(stage===2) { res.mercury+=2; res.sulfur+=2; res.crystal+=2; res.gems+=2; }
  if(stage===3) { hero.atk++; hero.def++; }
}

// Choose among unclaimed caches. Measure access after clearing guards and
// pickups, without relying on a hidden portal or the current treasury.
export function markPrize(s:GameState,previous?:MapObj) {
  if(previous?.prize===3) return;
  const stage=previous?.prize===1 ? 2 : previous?.prize===2 ? 3 : 1;
  const {map,towns}=s;
  const origin=previous ?? towns.reduce((a,b)=>a.y*map.w+a.x<b.y*map.w+b.x?a:b);
  const players=s.players.map(p=>({...p,explored:[],res:{...p.res,gold:10000,wood:50}}));
  const objects=s.objects.filter(o=>!['resource','monster','chest','artifact'].includes(o.type));
  const field=flood({...s,heroes:[],players,objects},{...s.heroes[0],owner:0,x:origin.x,y:origin.y});
  let best:MapObj|undefined, high=-Infinity;
  for(const o of s.objects) {
    if(o.type!=='chest') continue;
    const i=o.y*map.w+o.x;
    if(!Number.isFinite(field.cost[i])) continue;
    const sea=map.terrain[i]===T_WATER, below=!!levelAt(map,o.y);
    const distances=towns.map(t=>Math.hypot(t.x-o.x,t.y-o.y)).sort((a,b)=>a-b);
    const [near,second]=distances;
    const preferred=stage===1 ? !below && !sea : stage===2 ? sea : below;
    const guarded=stage===3 && s.objects.some(m=>m.type==='monster' && Math.max(Math.abs(m.x-o.x),Math.abs(m.y-o.y))<=1);
    // Favor contested ground over remote corners and discourage chaining
    // successive prizes with a single hero in one turn.
    const score=(preferred?500:0)+(guarded?24:0)+Math.min(near,22)-.65*(second-near)
      -(near<8?100:0)+(previous?Math.min(40,field.cost[i]/100):0);
    if(score>high) { high=score; best=o; }
  }
  if(best) best.prize=stage;
  return best;
}
