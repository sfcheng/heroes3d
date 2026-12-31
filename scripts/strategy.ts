import assert from 'node:assert/strict';
import { Game } from '../src/game/game';
import { Combat } from '../src/game/combat';
import { aiAct } from '../src/game/combatAI';
import { SPELLS } from '../src/data/spells';
import { decree, edictLocked, planEdict, rareResource, STUDY_MANA, TRADE_GOLD } from '../src/game/edicts';
import { decodeSave, encodeSave } from '../src/game/saves';
import { postGuard, secureGate, supportFront } from '../src/game/ai';
import { townWatch } from '../src/game/watch';
import { armyCount, artifactBonus, equipRelics, maxMana, maxMove } from '../src/game/rules';
import { acquireArtifacts, exchangeRelics, packed, relicSets, setBonus, toggleArtifact, worn } from '../src/game/relics';
import { ARTIFACT_LIST, HERO_DEFS } from '../src/data/heroes';
import { landmarks } from '../src/game/atlas';
import { MAPS } from '../src/game/mapgen';
import { deliverCaravans, fillCaravan, freight, quoteCaravan, sendCaravan } from '../src/game/caravans';
import { completed, discoveries, payContract } from '../src/game/expeditions';
import { arenaBattle, armyRetained, dailyMatch, exhibition, modes } from '../src/game/arena';
import { BattleLedger } from '../src/game/ledger';
import { chronicle, HISTORY_LIMIT } from '../src/game/chronicle';
import { unitHp } from '../src/game/combat';
import { T_WATER, levelAt } from '../src/game/types';

function encounter() {
  const g = Game.create({seed: 7, difficulty: 1});
  const h = g.heroesOf(0)[0];
  h.sp = 5;
  h.mana = 55;
  h.spells = ['chain','sunburst','fault','tide'];
  h.skills = {};
  const c = new Combat({
    att:{hero:h, army:[{id:'emerald',n:10},{id:'archer',n:30}], owner:0,name:'Wizard'},
    def:{hero:null, army:['imp','archer','demon','footman','griffin'].map(id => ({id,n:100})),owner:1,name:'Red'},
    town:false, terrain:0
  }, g.state.rng);
  c.obstacles.clear();
  c.units.forEach((u,i) => {
    [u.x,u.y] = [[4,4],[2,4],[6,4],[7,4],[8,4],[10,4],[0,0]][i];
  });
  return c;
}
{
  const c = encounter();
  const forecast = c.spellHits(0,SPELLS.chain,6,4);
  assert.deepEqual(forecast.map(f => f.damage),[130,91,64,45]);
  assert.deepEqual(forecast.map(f => f.target.uid), c.units.slice(2,6).map(t=>t.uid));
  const event = c.cast(0,'chain',6,4)[0];
  assert(event.t === 'spell');
  assert.deepEqual(event.hits.map(h=>h.dmg),forecast.map(f=>f.damage));
  assert.equal(c.heroes[0]!.mana,37);
  assert.equal(c.spellHits(0,SPELLS.chain,0,0).length,1);
}
{
  const c = encounter();
  assert.equal(c.cast(0,'sunburst',11,9).length,0);
  assert.equal(c.heroes[0]!.mana,55);
  const event = c.cast(0,'sunburst',4,4)[0];
  assert(event.t === 'spell');
  assert.deepEqual(event.hits.map(h=>h.uid),[c.units[1].uid,c.units[2].uid]);
  assert.equal(c.spellHits(0,SPELLS.sunburst,4,3).filter(h=>h.target === c.units[0]).length,1);
  const spell = aiAct(c,{kind:'hero',side:0}).find(e => e.t === 'spell');
  assert(spell && spell.hits.length >= 3 && spell.hits.every(h => !c.units.slice(0,2).some(u=>u.uid===h.uid)));
}
{
  const c=encounter();
  const [dragon,archer,enemy]=c.units;
  assert.equal(c.blastCells(SPELLS.fault,0,0).length,3);
  enemy.x=5; enemy.y=2;
  const hits=c.spellHits(0,SPELLS.fault,5,4);
  assert.deepEqual(hits.map(h=>h.target),[enemy,dragon]);
  const event=c.cast(0,'fault',5,4)[0];
  assert(event.t==='spell' && event.hits.length===2);
  assert.equal(c.heroes[0]!.mana,39);
  assert(!c.validTarget(0,SPELLS.tide,5,2));
  archer.x=3; archer.y=3;
  assert(c.validTarget(0,SPELLS.tide,3,3)); // Full-health anchor beside a wounded 2x2 ally.
  archer.count-=15;
  const preview=c.spellHealing(0,SPELLS.tide,archer);
  assert.equal(preview.length,2);
  const old=unitHp(enemy);
  const heals=c.cast(0,'tide',3,3).filter(e=>e.t==='heal');
  assert.deepEqual(heals.map(e=>e.amount),preview.map(r=>r.amount));
  assert(heals[1].raised>0);
  assert.equal(unitHp(enemy),old);
  assert.equal(c.heroes[0]!.mana,17);
  const fresh=encounter();
  assert.equal(fresh.cast(0,'tide',4,4).length,0);
  assert.equal(fresh.heroes[0]!.mana,55);
}
console.log('Advanced magic · targeting, damage, friendly fire and AI passed');

{
  const g = Game.create({seed: 7, difficulty: 1}), p = g.human;
  const start = g.income(p), gold = p.res.gold;
  assert.equal(decree(p),'works');
  assert(planEdict(p,1,'alchemy'));
  assert.equal(g.income(p)[rareResource(1)],start.crystal+1);
  assert(planEdict(p,1,'trade'));
  assert.equal(g.income(p).gold,start.gold+TRADE_GOLD);
  assert.equal(g.income(p).wood,start.wood-1);
  assert.equal(p.res.gold,gold);
  const data = encodeSave(g.state,null);
  assert.equal(decodeSave(data)?.state.players[0].pendingEdict,'trade');
  assert(!decodeSave(data.replace('"trade"','"unlimited"')));
  await g.endTurn();
  assert.equal(p.res.gold,gold+start.gold+TRADE_GOLD);
  assert(edictLocked(p,2) && !planEdict(p,7,'works'));
  assert(!p.pendingEdict);
  g.state.day=8;
  assert(planEdict(p,8,'study'));
  const hero = g.heroesOf(0)[0];
  hero.mana = 0;
  await g.endTurn();
  assert(hero.mana >= STUDY_MANA+1);
  assert(decodeSave(encodeSave(g.state,null)));
}
console.log('Royal edicts · reversible planning, forecast, saves and rollover passed');

{
  const g = Game.create({seed:7,difficulty:1});
  const t = g.townsOf(1)[0], rival = g.heroesOf(0)[0], p = g.state.players[1];
  g.state.current = 1;
  g.heroesOf(1)[0].x++;
  rival.x = t.x;
  rival.y = t.y+2;
  const tile = rival.y*g.state.map.w+rival.x;
  p.explored[tile]=0;
  const gold = p.res.gold;
  secureGate(g,t);
  assert.equal(p.res.gold,gold);
  assert.equal(townWatch(g.state,t).length,0);
  p.explored[tile]=1;
  assert.equal(townWatch(g.state,t)[0],rival);
  secureGate(g,t);
  assert(armyCount(t.garrison)>0 && p.res.gold<gold && p.res.gold>=gold*.35);
}
console.log('Town watch · hidden armies, nearby threats and paid defenders passed');

{
  const g = Game.create({seed:7,difficulty:1}), p = g.human, s = g.state;
  const wood = p.res.wood;
  assert(payContract(s,p,'claim'));
  assert(!payContract(s,p,'claim'));
  assert.equal(p.res.wood,wood+3);
  const save = decodeSave(encodeSave(s,null))!.state;
  assert(completed(save,save.players[0],'claim'));
  assert(payContract(s,s.players[1],'claim'));
  s.day = 8;
  assert(payContract(s,p,'claim'));
  assert.equal(p.res.wood,wood+6);
  assert(discoveries(s,p).length>0);
  p.explored.fill(0);
  assert.equal(discoveries(s,p).length,0);
}
console.log('Expeditions · one payout per player per week and fog of war passed');

{
  for (const mode of modes) {
    const config = exhibition();
    config.mode = mode;
    config.blue.tiers[1] = {elite:false,n:18};
    const {combat,side} = arenaBattle(config);
    assert.equal(combat.heroes[side]?.owner,0);
    assert.equal(combat.heroes[side]?.army[1]?.id,'archer');
    assert.equal(combat.heroes[side]?.army[1]?.n,18);
    assert.equal(combat.setup.town,mode!=='Field');
    assert.equal(combat.next([])?.kind,'hero');
    assert.equal(armyRetained(combat,side),100);
    assert(combat.flee(side));
    assert.equal(armyRetained(combat,side),0);
  }
  for (let day=1;day<=45;day++) {
    const date = new Date(Date.UTC(2026,0,day)).toISOString().slice(0,10);
    const config = dailyMatch(date);
    assert.notEqual(config.blue.faction,config.red.faction);
    const play = () => {
      const {combat,side} = arenaBattle(config);
      let moves = 0;
      while (!combat.over && ++moves<500) {
        const a = combat.next([]);
        if (a) aiAct(combat,a);
      }
      assert(combat.over && combat.winner>=0);
      assert(armyRetained(combat,side)>=0 && armyRetained(combat,side)<=100);
      return combat.result();
    };
    assert.deepEqual(play(),play());
    assert.deepEqual(config,dailyMatch(date));
  }
}
console.log('Arena · custom troops, all siege roles, 45 daily challenges and deterministic rematches passed');

{
  const c=encounter();
  const first=c.units[2];
  first.count=1;
  first.hp=1;
  const ledger=new BattleLedger(c);
  const health=(side:number) => c.units.filter(u=>u.side===side).reduce((sum,u)=>sum+unitHp(u),0);
  const allies=health(0), enemies=health(1);
  ledger.add(c.cast(0,'sunburst',4,4));
  const [caster]=ledger.rows(0);
  assert.equal(caster.damage,1);
  assert.equal(caster.kills,1);
  assert.equal(caster.friendly,allies-health(0));
  ledger.add(c.cast(0,'chain',7,4));
  assert.equal(caster.damage,enemies-health(1));
  const before=health(0);
  ledger.add(c.cast(0,'resurrect',2,4));
  assert.equal(caster.healing,health(0)-before);
}
console.log('Damage reports · overkill, friendly fire, multi-target damage and healing passed');

{
  const g=Game.create({seed:123,difficulty:1}), a=g.heroesOf(0)[0],b=g.heroesOf(1)[0];
  assert.deepEqual(relicSets.flatMap(s=>s.pieces).sort(),ARTIFACT_LIST.map(a=>a.id).sort());
  assert.equal(setBonus(['boots','boots'],'move'),0);
  assert.equal(setBonus(['ring','boots'],'move'),200);
  assert.equal(setBonus(['coin','boots','ring'],'luck'),1);
  assert.equal(setBonus(['coin','boots','ring'],'move'),200);
  assert(!exchangeRelics(a,b));
  b.owner=a.owner;
  a.artifacts=['boots','helm'];
  a.move=maxMove(a);a.mana=maxMana(a);
  const trade=exchangeRelics(a,b)!;
  assert(!trade.give(1,0) && !trade.give(0,-1));
  assert(trade.give(0,0) && trade.give(0,0));
  assert.equal(a.artifacts.length,2);
  equipRelics(a,trade.draft[0]);equipRelics(b,trade.draft[1]);
  assert(a.move<=maxMove(a) && a.mana<=maxMana(a));
  const before=[a.move,a.mana];
  equipRelics(a,b.artifacts);equipRelics(b,[]);
  assert.deepEqual([a.move,a.mana],before);
}
{
  const g=Game.create({seed:123,difficulty:1}), a=g.heroesOf(0)[0], b=g.heroesOf(1)[0];
  // Simulate a pre-equipment save with conflicting weapons and duplicates.
  a.artifacts=['sword','sword','shield','banner','wand','tome','helm'];
  const old=decodeSave(encodeSave(g.state,a.id))!.state.heroes.find(h=>h.id===a.id)!;
  assert.deepEqual(worn(old),['sword','shield','banner','helm']);
  assert.deepEqual(packed(old.artifacts,worn(old)),['sword','wand','tome']);
  assert.equal(artifactBonus(old,'atk'),4);
  assert.equal(artifactBonus(old,'sp'),0);
  assert(!equipRelics(a,a.artifacts,['sword','wand']));
  assert(!equipRelics(a,a.artifacts,['boots']));
  const staff=toggleArtifact(worn(a),'wand');
  equipRelics(a,a.artifacts,toggleArtifact(staff,'tome'));
  assert.equal(artifactBonus(a,'sp'),6);
  assert.equal(artifactBonus(a,'kn'),4);
  assert.equal(artifactBonus(a,'atk'),0);
  a.mana=maxMana(a);
  equipRelics(a,a.artifacts,toggleArtifact(worn(a),'tome'));
  assert.equal(a.mana,maxMana(a));
  assert.deepEqual(decodeSave(encodeSave(g.state,a.id))!.state.heroes.find(h=>h.id===a.id)!.equipped,worn(a));
  a.equipped=['shield','tome'];
  assert(!decodeSave(encodeSave(g.state,a.id)));
  a.equipped=['wand','helm'];
  b.owner=a.owner;
  acquireArtifacts(b,['sword','shield','shield']);
  const trade=exchangeRelics(a,b)!;
  assert(trade.swap(0,'wand'));
  assert(!trade.swap(0,'boots'));
  assert.deepEqual(trade.gear,[['helm','sword'],['shield','wand']]);
  assert(trade.give(0,trade.draft[0].indexOf('tome')));
  assert(!trade.gear[1].includes('tome'));
  assert.deepEqual(trade.draft.flat().sort(),[...a.artifacts,...b.artifacts].sort());
  assert.deepEqual(worn(a),['wand','helm']);
  assert.deepEqual(worn(b),['sword','shield']);
  assert(equipRelics(a,trade.draft[0],trade.gear[0]));
  assert(equipRelics(b,trade.draft[1],trade.gear[1]));
  assert.equal(artifactBonus(a,'atk'),3);
  assert.equal(artifactBonus(b,'def'),3);
  assert.equal(artifactBonus(b,'sp'),3);
}
console.log('Equipment · legacy saves, slots, duplicates, set changes, swaps and transfers passed');
{
  const g=Game.create({scenario:MAPS[10],difficulty:1}),s=g.state,p=g.human;
  const h=g.heroesOf(0)[0], t=g.townsOf(0)[0];
  const enemy=g.heroesOf(1)[0];
  enemy.x=t.x+2;enemy.y=t.y;
  const force=armyCount(h.army);
  postGuard(g,t,h);
  assert.equal(armyCount(t.garrison)+armyCount(h.army),force);
  assert(armyCount(t.garrison)>0 && armyCount(h.army)>0);
  s.usedHeroes=HERO_DEFS.map(d=>d.id);
  const candidates=g.tavernOffers(t);
  assert(candidates.length===3 && candidates.every(c=>!s.heroes.some(a=>a.defId===c.defId)));
  p.explored.fill(0);
  assert.equal(landmarks(s,0,0).length,0);
  p.explored.fill(1);
  for(const level of [0,1]) {
    const seen=landmarks(s,0,level);
    assert(seen.length>0 && seen.every(m=>Math.floor(m.y/s.map.w)===level));
    assert(seen.some(m=>m.town));
  }
}
console.log('Set bonuses, exchanges, guarding, tavern exhaustion and map layers passed');

function tradeRoute() {
  const g=Game.create({scenario:MAPS[10],difficulty:1,faction:'haven'});
  const origin=g.townsOf(0)[0],dest=g.townsOf(2)[0];
  origin.buildings.push('dwell2','dwell2Plus','market');
  origin.avail.archer=7;
  dest.owner=0;
  g.state.heroes=g.state.heroes.filter(h=>h.owner!==2);
  return {g,origin,dest};
}
{
  const {g,origin,dest}=tradeRoute();
  const wallet=g.human.res.gold, old=structuredClone(origin.avail);
  const order=fillCaravan(g,origin,dest);
  const quote=quoteCaravan(g,origin,dest,order)!;
  assert(quote.days>=2 && quote.fee===150*quote.days);
  assert(order.some(t=>t.id==='marksman'));
  assert(!sendCaravan(g,origin,dest,[...order,...order]));
  assert(!sendCaravan(g,origin,dest,[{id:'archer',n:1}]));
  assert(!sendCaravan(g,origin,dest,[{id:'marksman',n:8}]));
  assert(!sendCaravan(g,origin,origin,order));
  assert.equal(g.human.res.gold,wallet);
  assert.deepEqual(origin.avail,old);
  const cargo=sendCaravan(g,origin,dest,order)!;
  assert.equal(origin.avail.archer,0);
  assert.equal(g.human.res.gold,wallet-quote.cost.gold!);
  assert(!sendCaravan(g,origin,dest,order));
  const raw=encodeSave(g.state,null);
  assert(!decodeSave(raw.replace('"arrival":'+cargo.arrival,'"arrival":-1')));
  const restored=new Game(decodeSave(raw)!.state);
  const city=restored.state.towns.find(t=>t.id===dest.id)!;
  restored.state.day=cargo.arrival-1;
  deliverCaravans(restored);
  assert.equal(armyCount(city.garrison),0);
  restored.state.day++;
  city.garrison=Array.from({length:7},(_,i)=>({id:i?'archer':'peasant',n:1}));
  deliverCaravans(restored);
  assert.equal(armyCount(city.garrison),7+old.peasant);
  assert.deepEqual(restored.state.caravans![0].cargo,[{id:'marksman',n:7}]);
  city.garrison[1]=null;
  deliverCaravans(restored);
  deliverCaravans(restored);
  assert.equal(restored.state.caravans!.length,0);
  assert.equal(armyCount(city.garrison),6+old.peasant+7);
}
{
  const {g,origin,dest}=tradeRoute();
  const cargo=sendCaravan(g,origin,dest,[{id:'marksman',n:3}])!;
  const days=freight(g.state,origin,dest).days;
  g.state.day+=days;
  dest.owner=1;
  deliverCaravans(g);
  assert.equal(armyCount(dest.garrison),0);
  assert.equal(cargo.destination,origin.id);
  assert.equal(cargo.arrival,g.state.day+days);
  g.state.day+=days;
  assert(g.changeGuard(origin));
  const commander=g.townHero(origin)!;
  const before=armyCount(commander.army);
  deliverCaravans(g);
  assert.equal(armyCount(commander.army),before+3);
}
{
  const {g,origin,dest}=tradeRoute();
  const rival=g.heroesOf(1)[0];
  const friendly=g.heroesOf(0)[0];
  friendly.y+=5;
  rival.x=dest.x+2; rival.y=dest.y;
  g.human.explored.fill(0);
  origin.avail.archer=50;
  supportFront(g,g.human,[origin,dest]);
  assert.equal(g.state.caravans?.length??0,0);
  g.human.explored[rival.y*g.state.map.w+rival.x]=1;
  const gold=g.human.res.gold;
  supportFront(g,g.human,[origin,dest]);
  supportFront(g,g.human,[origin,dest]);
  assert.equal(g.state.caravans?.length,1);
  assert(g.human.res.gold>=.6*gold && g.human.res.gold<gold);
}
console.log('Caravans · price, stock, stale orders, saves, delivery, overflow, diversion, AI and commander passed');

{
  const g=Game.create({scenario:MAPS[0],difficulty:1});
  const s=g.state;
  const mine=s.objects.find(o=>o.type==='mine' && !g.monsterNear(o.x,o.y))!;
  assert(mine);
  const enemy=g.heroesOf(1)[0];
  await g.interact(enemy,mine,true);
  assert(!s.chronicle?.length);
  await g.interact(g.heroesOf(0)[0],mine,true);
  await g.interact(enemy,mine,true);
  const log=s.chronicle!;
  assert.equal(log[0].kind,'loss');
  assert.equal(log[0].x,mine.x);
  assert.equal(log[0].y,mine.y);
  assert.deepEqual(decodeSave(encodeSave(s,null))!.state.chronicle,log);
  for(let i=0;i<=HISTORY_LIMIT;i++) chronicle(s,'level',enemy,'Entry '+i,'');
  assert.equal(log.length,HISTORY_LIMIT);
  assert.equal(log[0].title,'Entry '+HISTORY_LIMIT);
  log[0].title='<invalid>';
  assert(!decodeSave(encodeSave(s,null)));
}
console.log('Journal history · location, hidden events, loss, size limit and validation passed');

for(const scenario of MAPS) {
  const initial=Game.create({scenario,difficulty:1}).state;
  for(let startingSeat=1;startingSeat<initial.players.length;startingSeat++) {
    const game=Game.create({scenario,difficulty:1,startingSeat});
    const s=game.state,chosen=initial.towns[startingSeat],hero=game.heroesOf(0)[0];
    assert.deepEqual([hero.x,hero.y],[chosen.x,chosen.y]);
    assert.equal(game.visitingHero(game.townsOf(0)[0]),hero);
    assert.deepEqual(s.map,initial.map);
    assert.deepEqual(s.objects,initial.objects);
    assert.equal(decodeSave(encodeSave(s,hero.id))?.state.startingSeat,startingSeat);
  }
}
console.log('Starting castles · every scenario, alternate seat, stable geography and save passed');

for(const scenario of MAPS) {
  const g=Game.create({scenario,difficulty:1}),s=g.state,m=s.map;
  g.hooks.chest=async ()=>'gold';
  for(const stage of [1,2,3]) {
    const prize=s.objects.find(o=>o.prize);
    assert(prize && prize.prize===stage,m.name);
    const index=prize.y*m.w+prize.x;
    assert(s.players.every(p=>p.explored[index]));
    assert.equal(m.terrain[index]===T_WATER,stage===2 && !!m.levels);
    assert.equal(!!levelAt(m,prize.y),stage===3 && m.levels===2);
    assert.equal(decodeSave(encodeSave(s,null))?.state.objects.find(o=>o.prize)?.prize,stage);
    const hero=g.heroesOf(stage===2?1:0)[0],p=s.players[hero.owner];
    const {wood,ore,gems}=p.res,{atk,def}=hero;
    // Simulate the guards already defeated. Sail the last step for real.
    s.objects=s.objects.filter(o=>o.type!=='monster' || Math.hypot(o.x-prize.x,o.y-prize.y)>2);
    if(m.terrain[index]===T_WATER) {
      hero.x=prize.x-1;
      hero.y=prize.y;
      await g.moveHero(hero,g.path(hero,prize.x,prize.y)!);
      assert.equal(hero.x,prize.x-1);
    } else await g.interact(hero,prize);
    assert(!s.objects.includes(prize));
    await g.interact(hero,prize);
    if(stage===1) assert.deepEqual([p.res.wood,p.res.ore],[wood+6,ore+6]);
    if(stage===2) assert.equal(p.res.gems,gems+2);
    if(stage===3) assert.deepEqual([hero.atk,hero.def],[atk+1,def+1]);
  }
  assert(!s.objects.some(o=>o.prize));
}
console.log('Treasure race · public stages, sea pickup, AI rewards, saves and final prize passed');
