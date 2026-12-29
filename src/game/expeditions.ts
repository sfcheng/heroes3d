import { CREATURES } from '../data/creatures';
import { weekOf } from './rules';
import { type Cost, type GameState, type MapObj, type Player } from './types';

export const contracts = ['hunt','claim','relic'] as const;
export type Contract = typeof contracts[number];
export const offers:Record<Contract,{name:string;goal:string;reward:Cost}> = {
  hunt:{name:'Monster hunt',goal:'Defeat a warband or tier IV+ guard',reward:{gold:800}},
  claim:{name:'Frontier',goal:'Take a mine',reward:{wood:3,ore:3}},
  relic:{name:'Relic seeker',goal:'Find an artifact',reward:{crystal:2,gems:2}},
};

export function objective(o:MapObj,p:Player):Contract | undefined {
  if (o.type === 'mine' && o.owner !== p.id) return 'claim';
  if (o.type === 'artifact') return 'relic';
  if (o.type === 'monster' && (o.escort || CREATURES[o.creature!].tier >= 4)) return 'hunt';
}

export const completed = (s:GameState,p:Player,id:Contract) => p.contracts?.[id] === weekOf(s.day);

export function payContract(s:GameState,p:Player,id:Contract) {
  if (completed(s,p,id)) return false;
  (p.contracts ??= {})[id] = weekOf(s.day);
  const reward = offers[id].reward;
  for (const k of Object.keys(reward) as (keyof Cost)[]) p.res[k] += reward[k]!;
  return true;
}

// Never disclose unscouted sites, even for a contract that's already been paid.
export const discoveries = (s:GameState,p:Player) =>
  s.objects.filter(o=>p.explored[o.y*s.map.w+o.x] && !['resource','door'].includes(o.type));
