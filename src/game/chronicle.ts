import type { GameState } from './types';

export const eventKinds=['victory','defeat','claim','loss','relic','contract','delivery','level'] as const;
export const HISTORY_LIMIT=80;
export interface ChronicleEntry {
  kind:typeof eventKinds[number];
  day:number;
  title:string;
  detail:string;
  x:number;
  y:number;
}

/** A player's own reports and public objectives. Locations remain fixed when an army moves. */
export function chronicle(s:GameState, kind:ChronicleEntry['kind'], where:{x:number;y:number},
  title:string, detail:string) {
  const {x,y}=where;
  const entries=s.chronicle??=[];
  entries.unshift({day:s.day,kind,x,y,title:title.slice(0,120),detail:detail.slice(0,120)});
  if(entries.length>HISTORY_LIMIT) entries.length=HISTORY_LIMIT;
}
