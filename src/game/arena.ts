import { pick, rndInt } from '../core/util';
import { CREATURES, factionCreatures } from '../data/creatures';
import { HERO_DEFS } from '../data/heroes';
import { Combat, type BattleSide, type BattleSetup } from './combat';
import { armyPower, emptyArmy, xpForLevel } from './rules';
import { FACTIONS, T_ASH, T_GRASS, T_SNOW, T_CAVERN, type FactionId, type Hero } from './types';

export const grounds = [T_GRASS,T_SNOW,T_ASH,T_CAVERN];
export const modes = ['Field','Attack','Defend'] as const;
export const schools = ['Vanguard','Storm','Sunfire','Stone','Tide'] as const;
export type SchoolKit = typeof schools[number];
export interface Champion {
  faction:FactionId;
  kit:SchoolKit;
  // One stack per tier. Zero leaves the tier out of this battle.
  tiers:{elite:boolean; n:number}[];
}
export interface Match {
  blue:Champion;
  red:Champion;
  terrain:number;
  mode:typeof modes[number];
  seed:number;
}

export function champion(faction:FactionId,kit:SchoolKit):Champion {
  // Adjust starting numbers to account for spell kits and racial abilities.
  // Tier VII is capped separately. Empty ranks are editable in Custom.
  const budget = [0,5500,0,5600,5500,6200];
  const supply = ({haven:1.08,inferno:1.14,sylvan:.97,necropolis:.71,academy:1.1})[faction] *
    ({Vanguard:1.14,Storm:.98,Sunfire:1.04,Stone:1.11,Tide:1.22})[kit];
  const tiers = factionCreatures(faction).map((c,i) => ({
    elite:true, n:i===6 ? (kit==='Vanguard' || kit==='Tide' ? 2 : 1) : Math.round(budget[i]*supply/CREATURES[c.upgradeId!].power),
  }));
  return { faction, kit, tiers };
}

export function exhibition():Match {
  return {blue:champion('haven','Storm'),red:champion('inferno','Sunfire'),mode:'Field',terrain:T_GRASS,seed:1563};
}

export function dailyMatch(date:string):Match {
  const rng = {s:Number(date.replaceAll('-',''))};
  const faction = pick(rng,FACTIONS);
  const blue = champion(faction,pick(rng,schools));
  const red = champion(pick(rng,FACTIONS.filter(f=>f!==faction)),pick(rng,schools));
  return {blue,red,terrain:pick(rng,grounds),mode:pick(rng,modes),seed:rndInt(rng,1,999999)};
}

export function contender(config:Champion,owner:number): BattleSide {
  const { faction,kit } = config;
  const template = HERO_DEFS.filter(h=>h.faction===faction)[schools.indexOf(kit)];
  const units = factionCreatures(faction);
  const army = emptyArmy();
  config.tiers.forEach(({elite,n},i)=>{
    if (n) army[i] = {id:elite ? units[i].upgradeId! : units[i].id,n};
  });
  const warrior = kit==='Vanguard';
  const magic={Storm:'airMagic',Sunfire:'fireMagic',Stone:'earthMagic',Tide:'waterMagic'} as const;
  const hero:Hero = {
    id:owner+1,owner,faction,army,defId:template.id,name:template.name,cls:template.cls,
    level:12,xp:xpForLevel(12),x:0,y:0,move:0,visited:[],artifacts:[],
    atk:warrior?7:3,def:warrior || kit==='Tide' ? 6 : 3,kn:warrior?3:6,sp:warrior?2:7,mana:warrior?30:60,
    skills:warrior ? {offense:3,archery:3,defense:3,leadership:1} :
      {spellWisdom:3,sorcery:2,[magic[kit]]:3,...(kit==='Tide'?{defense:1}:{})},
    spells:{
      Vanguard:['haste','bless','stoneskin','resurrect'],
      Storm:['chain','bolt','haste','resurrect'],
      Sunfire:['sunburst','fireball','bless','meteor'],
      Stone:['fault','meteor','stoneskin','curse'],
      Tide:['tide','resurrect','slow','fireball'],
    }[kit],
  };
  return {hero,army,name:template.name,owner,lastStand:true,ai:owner===1};
}

export function arenaBattle(match:Match) {
  const player = contender(match.blue,0), enemy = contender(match.red,1);
  const defending = match.mode==='Defend';
  const setup:BattleSetup = {att:defending?enemy:player,def:defending?player:enemy,
    terrain:match.terrain,town:match.mode!=='Field',fortification:2};
  const combat = new Combat(setup,{s:match.seed});
  // Both champions have a spell ready before the opening charge.
  combat.heroAtb = [.98,.98];
  return {combat,side:defending?1:0};
}

export function armyRetained(c:Combat,side:number) {
  const original = armyPower(side ? c.setup.def.army : c.setup.att.army);
  return Math.round(100*armyPower(c.result().armies[side])/Math.max(1,original));
}
