import { ARTIFACTS, type ArtifactDef, type ArtifactSlot } from '../data/heroes';
import type { Hero } from './types';

export type BonusKey = Exclude<keyof ArtifactDef,'id'|'name'|'desc'|'slot'>;

/** The inventory owns every copy. Only the first copy of a worn id is active. */
export function fillSlots(items:readonly string[], current:readonly string[]=[]) {
  const gear=[...current];
  for(const id of items) {
    if(!inSlot(gear,ARTIFACTS[id].slot)) gear.push(id);
  }
  return gear;
}

export const worn = (hero:Hero) => hero.equipped ?? fillSlots(hero.artifacts);
export const inSlot = (gear:readonly string[],slot:ArtifactSlot) => gear.find(id=>ARTIFACTS[id].slot===slot);
export const packed = (items:readonly string[],gear:readonly string[]) =>
  items.filter((id,i)=>!gear.includes(id) || items.indexOf(id)!==i);

export function validEquipment(items:readonly string[],gear:readonly string[]) {
  return gear.every(id=>items.includes(id) && Object.hasOwn(ARTIFACTS,id)) &&
    new Set(gear.map(id=>ARTIFACTS[id].slot)).size===gear.length;
}

export function toggleArtifact(gear:readonly string[], id:string) {
  const next=gear.filter(other=>ARTIFACTS[other].slot!==ARTIFACTS[id].slot);
  if(!gear.includes(id)) next.push(id);
  return next;
}

export function acquireArtifacts(hero:Hero,items:string[]) {
  if(!items.length) return;
  hero.equipped=fillSlots(items,worn(hero));
  hero.artifacts.push(...items);
}

interface RelicSet {
  name:string;
  pieces:string[];
  pair:Partial<Record<BonusKey,number>>;
  full:Partial<Record<BonusKey,number>>;
  pairLabel:string;
  fullLabel:string;
}

export const relicSets:RelicSet[] = [
  {name:'Lion Guard',pieces:['sword','shield','banner'],pair:{atk:1,def:1},full:{morale:1},
    pairLabel:'+1 Attack & Defense',fullLabel:'+1 Morale'},
  {name:'Star Council',pieces:['helm','tome','wand'],pair:{sp:1},full:{kn:2},
    pairLabel:'+1 Spellpower',fullLabel:'+2 Knowledge'},
  {name:'Fortune’s Road',pieces:['boots','coin','ring'],pair:{move:200},full:{luck:1},
    pairLabel:'+2 movement',fullLabel:'+1 Luck'},
  {name:'Wyrm Heart',pieces:['gauntlets','mail','amulet'],pair:{def:1},full:{atk:2,sp:1},
    pairLabel:'+1 Defense',fullLabel:'+2 Attack & +1 Spellpower'},
];

export const setOf=(id:string)=>relicSets.find(set=>set.pieces.includes(id))!;
export const piecesHeld=(items:readonly string[],set:RelicSet)=>set.pieces.filter(id=>items.includes(id)).length;

export function setBonus(items:readonly string[],key:BonusKey) {
  if(items.length<2) return 0;
  let bonus=0;
  for(const set of relicSets) {
    if (!set.pair[key] && !set.full[key]) continue;
    const n=piecesHeld(items,set);
    if (n>=2) bonus+=set.pair[key]??0;
    if (n===3) bonus+=set.full[key]??0;
  }
  return bonus;
}

/** Equipment is shared only between the two heroes in a meeting, never with a bare garrison. */
export function exchangeRelics(a:Hero,b:Hero) {
  if (a===b || a.owner!==b.owner) return;
  const draft=[a.artifacts.slice(),b.artifacts.slice()];
  const gear=[worn(a).slice(),worn(b).slice()];
  return {
    draft,gear,
    give(side:number,index:number) {
      if((side!==0 && side!==1) || !Number.isInteger(index) || !draft[side][index]) return false;
      const [id]=draft[side].splice(index,1);
      if(!draft[side].includes(id)) gear[side]=gear[side].filter(item=>item!==id);
      draft[1-side].push(id);
      gear[1-side]=fillSlots([id],gear[1-side]);
      return true;
    },
    swap(side:number,id:string) {
      if(!gear[side]?.includes(id)) return false;
      const other=inSlot(gear[1-side],ARTIFACTS[id].slot);
      if(!other || other===id) return false;
      draft[side][draft[side].indexOf(id)]=other;
      draft[1-side][draft[1-side].indexOf(other)]=id;
      gear[side]=toggleArtifact(gear[side],other);
      gear[1-side]=toggleArtifact(gear[1-side],id);
      return true;
    },
  };
}
