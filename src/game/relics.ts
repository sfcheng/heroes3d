import type { ArtifactDef } from '../data/heroes';
import type { Hero } from './types';

export type BonusKey = Exclude<keyof ArtifactDef,'id'|'name'|'desc'>;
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
  return {
    draft,
    give(side:number,index:number) {
      if((side!==0 && side!==1) || !Number.isInteger(index) || !draft[side][index]) return false;
      draft[1-side].push(...draft[side].splice(index,1));
      return true;
    },
  };
}
