import assert from 'node:assert/strict';
import { Game } from '../src/game/game';
import { RES_IDS } from '../src/game/types';
import { MAPS } from '../src/game/mapgen';
import { dominion, HOLD_DAYS, TRIBUTE, updateDominion } from '../src/game/beacons';
import { flood } from '../src/game/path';
import { armyCount, emptyArmy } from '../src/game/rules';
import { guardArmy, spoils } from '../src/game/warbands';
import { encodeSave, decodeSave } from '../src/game/saves';

for (const scenario of MAPS) {
  if (!('beacons' in scenario)) continue;
  for (const difficulty of [0,1,2]) {
    const g = Game.create({scenario,difficulty}), s=g.state, w=s.map.w;
    const {sites,need} = dominion(s);
    assert.equal(sites.length,scenario.beacons);
    for (const res of RES_IDS) assert(s.objects.some(o=>o.type==='mine' && o.res===res),scenario.name+' missing '+res);
    assert(sites.every(o=>g.monsterNear(o.x,o.y)?.escort?.length===2));
    for(const h of s.heroes) {
      const f = flood(s,h);
      for(const site of sites) {
        const leg=g.adventurePath(h,site.x,site.y);
        assert(leg?.length,scenario.name+' no approach for '+h.owner+' to '+site.beacon);
        const end=leg.at(-1)!;
        assert.deepEqual(leg,g.path(h,end.x,end.y));
      }
      for(const res of ['wood','ore']) assert(s.objects.some(o=>o.type==='mine' && o.res===res &&
          f.cost[o.y*w+o.x]<=h.move),scenario.name+' starting '+res+' player '+h.owner);
    }
    s.objects=s.objects.filter(o=>o.type!=='monster');
    for(const h of s.heroes) {
      const f = flood(s,h);
      for (const o of sites) assert(Number.isFinite(f.cost[o.y*w+o.x]),scenario.name+' unreachable beacon');
    }
    const before=g.income(g.human).gold;
    const capture = async (pid:number,i:number) => {
      const h=s.heroes[pid], o=sites[i];
      h.x=o.x; h.y=o.y+1;
      await g.interact(h,o);
    };
    for (let i=0;i<need;i++) await capture(0,i);
    assert.equal(g.income(g.human).gold,before+need*TRIBUTE);
    updateDominion(s,true);
    assert.equal(decodeSave(encodeSave(s,null))?.state.dominion?.days,1);
    await capture(1,0);
    assert(!s.dominion);
    await capture(0,0);
    for(let i=1;i<HOLD_DAYS;i++) updateDominion(s,true);
    assert.equal(s.winner,null);
    updateDominion(s,true);
    assert.equal(s.winner,0);
    console.log(scenario.name,difficulty,'OK');
  }
}

for (const option of ['gold','rescue','full','retreat']) {
  const g=Game.create({scenario:MAPS[0],difficulty:1}), s=g.state, h=s.heroes[0];
  const m=s.objects.find(o=>o.escort)!;
  if (option==='full') h.army=Array.from({length:7},()=>({id:'peasant',n:2}));
  const gold=g.human.res.gold, count=armyCount(h.army);
  const prize=spoils(h);
  let offers=0;
  g.hooks.spoils=async reward=>{
    offers++;
    assert.equal(reward.room,option!=='full');
    return option==='gold'?'gold':'rescue';
  };
  const retreat=option==='retreat';
  const survivors=guardArmy(m);
  survivors[0]=null;
  g.hooks.battle=async setup=>{
    assert.deepEqual(setup.def.army,guardArmy(m));
    return {winner:retreat?1:0, armies:retreat?[emptyArmy(),survivors]:[structuredClone(h.army),emptyArmy()],
      losses:[{},{}],xp:[0,0],fled:retreat?0:-1};
  };
  assert.equal(await g.fightMonster(h,m),!retreat);
  if (retreat) {
    const saved=decodeSave(encodeSave(s,null))!.state;
    assert.deepEqual(guardArmy(saved.objects.find(o=>o.id===m.id)!).filter(Boolean),survivors.filter(Boolean));
  } else assert.equal(await g.fightMonster(h,m),false);
  assert.equal(offers,retreat?0:1);
  assert.equal(g.human.res.gold,gold+(retreat?0:800)+(option==='full'||option==='gold'?prize.gold:0));
  assert.equal(armyCount(h.army),retreat?0:count+(option==='rescue'?prize.n:0));
}
console.log('Warband retreat, rewards and full armies OK');
