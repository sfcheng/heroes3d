/** Run the same seeded calendar of daily duels for each balance pass. */
import { arenaBattle, dailyMatch } from '../src/game/arena';
import { aiAct } from '../src/game/combatAI';

const count = Number(process.argv[2] ?? 600);
if (!Number.isInteger(count) || count<1 || count>10000) throw Error('Choose 1–10000 duels.');
const sample = new Map<string,{played:number; wins:number; actions:number}>();
function record(key:string, won:boolean, actions:number) {
  const row=sample.get(key) ?? {played:0,wins:0,actions:0};
  row.played++;
  row.wins+=Number(won);
  row.actions+=actions;
  sample.set(key,row);
}

for(let day=1;day<=count;day++) {
  const date=new Date(Date.UTC(2026,0,day)).toISOString().slice(0,10);
  const match=dailyMatch(date);
  const {combat,side}=arenaBattle(match);
  let actions=0;
  while (!combat.over && actions<800) {
    const actor=combat.next([]);
    if (!actor) break;
    aiAct(combat,actor);
    actions++;
  }
  if (!combat.over) throw Error('Unresolved duel on '+date);
  const won=combat.winner===side;
  for (const [team,win] of [[match.blue,won],[match.red,!won]] as const) {
    record('Kit · '+team.kit,win,actions);
    record('Faction · '+team.faction,win,actions);
  }
  record('Player role · '+match.mode,won,actions);
}

console.table(Object.fromEntries([...sample].sort(([a],[b])=>a.localeCompare(b)).map(([key,row])=>
  [key,{played:row.played,wins:row.wins,percent:(100*row.wins/row.played).toFixed(1),
    meanActions:(row.actions/row.played).toFixed(1)}])));
