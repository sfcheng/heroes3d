import type { BattleLedger } from '../game/ledger';
import { PLAYER_COLORS } from '../game/types';
import { heroPortrait, creaturePortrait } from '../render/portraits';
import { buildingIcon } from './illustrations';
import './battleReport.css';

export function battleReport(ledger:BattleLedger,side:number,round:number) {
  return `<div class="battle-recap"><header>Round ${round} · Battle report</header>
    ${breakdown(ledger,side,false)}${breakdown(ledger,1-side,true)}</div>`;
}

function breakdown(ledger:BattleLedger,side:number,enemy:boolean) {
  const rows=ledger.rows(side);
  if(!rows.length) return '<small>'+(enemy?'Enemy':'Your army')+' · No damage or healing</small>';
  const total=rows.reduce((sum,row)=>sum+row.damage,0);
  const lines=rows.map(r=>{
    const image=r.hero?heroPortrait(r.hero,PLAYER_COLORS[enemy?1:0]):r.creature?creaturePortrait(r.creature):null;
    const pct=total ? r.damage/total*100 : 0;
    return `<div class="battle-entry">
      ${image ? '<img alt="" src="'+image+'">' : buildingIcon('haven','castle')}
      <div><b>${r.name}</b><small>${[
        r.damage ? r.damage+' damage' : '',
        r.kills ? r.kills+(r.kills===1?' kill':' kills') : '',
        r.healing ? '+'+r.healing+' HP' : '',
        r.raised ? r.raised+' raised' : '',
        r.friendly ? r.friendly+' friendly fire' : '',
      ].filter(Boolean).join(' · ')}</small>
      <div class="damage-line"><i style="width:${pct}%"></i></div></div>
    </div>`;
  }).join('');
  return `<details class="battle-report${enemy?' enemy':''}" name="battle-breakdown">
    <summary>${enemy?'Enemy':'Your army'} · ${total} damage</summary>
    <div class="battle-lines" tabindex="0">${lines}</div>
  </details>`;
}
