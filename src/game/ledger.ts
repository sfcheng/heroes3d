import { type Combat, type CEvent, unitHp } from './combat';

interface Entry {
  side:number;
  name:string;
  creature?:string;
  hero?:string;
  damage:number;
  kills:number;
  healing:number;
  raised:number;
  friendly:number;
}

/** Battle-local totals. Track actual lost HP so a huge overkill cannot win the damage ranking. */
export class BattleLedger {
  private entries = new Map<number,Entry>();
  private hp:number[];
  constructor(private c:Combat) {
    this.hp = c.units.map(unitHp);
    for (const u of c.units) this.entries.set(u.uid,{
      side:u.side,name:u.def.plural,creature:u.def.id,damage:0,kills:0,healing:0,raised:0,friendly:0,
    });
    c.heroes.forEach((hero,side)=>{
      if (hero) this.entries.set(-1-side,{side,name:hero.name,hero:hero.defId,damage:0,kills:0,healing:0,raised:0,friendly:0});
    });
    if(c.setup.town) this.entries.set(-3,{side:1,name:'Towers',damage:0,kills:0,healing:0,raised:0,friendly:0});
  }

  add(events:CEvent[]) {
    for(const e of events) {
      if(e.t==='heal') {
        this.hp[e.uid]+=e.amount;
        // Healing springs belong to the battlefield.
        const source=e.spring===undefined ? this.entries.get(e.from ?? (-1-this.c.units[e.uid].side)) : undefined;
        if (source) {
          source.healing+=e.amount;
          source.raised+=e.raised;
        }
        continue;
      }
      if (e.t!=='spell' && e.t!=='heroStrike' && e.t!=='strike' && e.t!=='tower') continue;
      const source=this.entries.get(e.t==='tower'?-3:e.t==='strike'?e.from:-1-e.side);
      for (const hit of e.t==='spell'?e.hits:[e]) {
        const actual=Math.min(hit.dmg,this.hp[hit.uid]);
        this.hp[hit.uid]-=actual;
        if(!source) continue;
        if(this.c.units[hit.uid].side===source.side) source.friendly+=actual;
        else {
          source.damage+=actual;
          source.kills+=hit.killed;
        }
      }
    }
  }

  rows(side:number) {
    return Array.from(this.entries.values()).filter(e=>e.side===side && (e.damage||e.healing||e.friendly))
      .sort((a,b)=>b.damage-a.damage || b.healing-a.healing);
  }
}
