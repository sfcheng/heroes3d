import { ARTIFACTS } from '../data/heroes';
import { SPELLS } from '../data/spells';
import { beaconName } from './beacons';
import { habitats } from './sites';
import { levelAt, T_PORT, T_STAIRS, STAT_NAMES, type GameState, type ResId } from './types';

export const MINE_NAMES: Record<string, string> = {
  gold: 'Gold Mine', wood: 'Sawmill', ore: 'Ore Pit', mercury: "Alchemist's Lab",
  sulfur: 'Sulfur Dune', crystal: 'Crystal Cavern', gems: 'Gem Pond',
};

export const layers=['Armies','Economy','Travel','Treasures'] as const;
export type Layer=typeof layers[number];
export interface Landmark {
  x:number;
  y:number;
  layer:Layer;
  name:string;
  owner?:number;
  mark:string;
  canPlan:boolean;
  hero?:string;
  town?:number;
  art?:string;
  troop?:string;
  resource?:ResId;
}

export function landmarks(s:GameState,owner:number,level:number) {
  const {map}=s;
  const sites:Landmark[]=[];
  const visible=(x:number,y:number)=>levelAt(map,y)===level && s.players[owner].explored[y*map.w+x];
  for(const t of s.towns) if(visible(t.x,t.y)) sites.push({
    x:t.x,y:t.y,name:t.name,owner:t.owner,layer:'Armies',mark:'♜',town:t.id,canPlan:true,
  });
  for(const hero of s.heroes) if(hero.stationedAt===undefined && visible(hero.x,hero.y)) sites.push({
    x:hero.x,y:hero.y,name:hero.name,owner:hero.owner,layer:'Armies',mark:'♞',hero:hero.defId,canPlan:hero.owner!==owner,
  });
  for(const o of s.objects) {
    const {x,y}=o;
    if(!visible(x,y)) continue;
    const add=(layer:Layer,mark:string,name:string,canPlan=true)=>sites.push({
      x,y,owner:o.owner,layer,mark,name,canPlan,art:o.artifact,troop:o.creature,resource:o.res,
    });
    switch(o.type) {
      case 'beacon':add('Armies','◆',beaconName(o));break;
      case 'mine':add('Economy','⚒',MINE_NAMES[o.res!]);break;
      case 'market':add('Economy','⚖','Marketplace');break;
      case 'habitat':add('Economy','♙',habitats[o.creature!]);break;
      case 'windmill':add('Economy','✣',level?'Foundry':'Windmill');break;
      case 'artifact':add('Treasures','★',ARTIFACTS[o.artifact!].name);break;
      case 'statStone':add('Treasures','✦','+1 '+STAT_NAMES[o.stat!]);break;
      case 'learnStone':add('Treasures','✦','Learning Stone');break;
      case 'shrine':add('Treasures','✵','Shrine · '+SPELLS[o.spell!].name);break;
      case 'well':add('Treasures','✧','Magic Well');break;
      case 'chest':add('Treasures','♦',o.prize?'Treasure race '+o.prize+'/3':'Treasure Chest');break;
      case 'door':add('Travel','◉',o.doorMode==='both' ? 'Two-way door' : o.doorMode==='exit'?'Door exit':'Door entrance',o.doorMode!=='exit');break;
    }
  }
  const start=level*map.w*map.w;
  for(let i=start;i<start+map.w*map.w;i++) {
    const x=i%map.w,y=Math.floor(i/map.w);
    if(!visible(x,y)) continue;
    if(map.terrain[i]===T_STAIRS) sites.push({x,y,name:level?'Ascent':'Descent',layer:'Travel',mark:level?'↑':'↓',canPlan:true});
    if(map.terrain[i]===T_PORT) sites.push({x,y,name:'Harbor',layer:'Travel',mark:'⚓',canPlan:true});
  }
  for(const i of s.boats??[]) {
    const x=i%map.w,y=Math.floor(i/map.w);
    if(visible(x,y)) sites.push({x,y,name:'Moored boat',layer:'Travel',mark:'⛵',canPlan:true});
  }
  return sites;
}
