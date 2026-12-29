import { CREATURES } from '../data/creatures';
import type { Game } from '../game/game';
import { fillCaravan, freight, quoteCaravan, sendCaravan, supplies } from '../game/caravans';
import { armyCount } from '../game/rules';
import type { Town } from '../game/types';
import { creaturePortrait } from '../render/portraits';
import { bindDetails, costHtml, dialog, h, inspectCreature, resIcon } from './dom';
import { townIcon } from './illustrations';
import { sfx } from './audio';
import './caravans.css';

const eta=(days:number)=>days===1?'Tomorrow':days+' days';
export function shipments(g:Game) {
  const queue=g.state.caravans?.filter(c=>c.owner===g.human.id)??[];
  const panel=h('section','shipments');
  if(!queue.length) return panel;
  panel.append(h('h4','','Caravans · '+queue.length));
  for(const c of queue) {
    const row=h('div','shipment');
    const town=g.state.towns.find(t=>t.id===c.destination)!;
    const days=c.arrival-g.state.day;
    const state=town.owner!==c.owner?'Diverting':days<=0?'Garrison full':eta(days);
    const title=h('span');
    title.append(h('b','',town.name),h('small',days<=0?'err':'muted',state));
    row.append(h('span','',townIcon(town)),title);
    for (const stack of c.cargo) {
      const btn=h('button','slot','<img alt="" src="'+creaturePortrait(stack.id)+'"><span class="count">'+stack.n+'</span>');
      btn.title=stack.n+' '+CREATURES[stack.id].plural;
      btn.setAttribute('aria-label',btn.title);
      bindDetails(btn,()=>inspectCreature(stack.id));
      btn.onclick=()=>inspectCreature(stack.id);
      row.append(btn);
    }
    panel.append(row);
  }
  return panel;
}

export async function caravanDialog(g:Game,from:Town) {
  const destinations=g.townsOf(from.owner).filter(t=>t!==from);
  if(!destinations.length) return;
  const stock=supplies(g,from);
  const body=h('div','caravan');
  const targets=h('div','caravan-targets');
  let to=destinations[0];
  const manifest=h('div','manifest');
  const footer=h('div','freight-totals');
  const select=h('button','btn small','Fill');
  const reset=h('button','btn small','Clear');
  const total=h('strong');
  const details=h('small');
  const send=h('button','btn primary','Dispatch');
  const inputs:HTMLInputElement[]=[];
  const buttons:HTMLButtonElement[]=[];
  const order=()=>stock.map(({id},i)=>({id,n:Number(inputs[i].value)})).filter(t=>t.n>0);
  function sync() {
    const stacks=order();
    const estimate=quoteCaravan(g,from,to,stacks);
    const {fee,days}=freight(g.state,from,to);
    total.innerHTML=estimate ? costHtml(estimate.cost,g.human.res) : 'Choose recruits';
    send.disabled=!estimate?.affordable || !estimate.fits;
    details.className=estimate && send.disabled ? 'err':'muted';
    details.innerHTML=estimate && !estimate.fits?'No garrison space':estimate && !estimate.affordable?
      'Insufficient resources':eta(days)+' · Includes '+resIcon('gold')+fee+' freight';
    send.textContent='Dispatch'+(stacks.length?' · '+armyCount(stacks):'');
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(to===destinations[i])));
  }
  for(const t of destinations) {
    const button=h('button','btn',townIcon(t));
    const txt=h('span');
    txt.append(h('b','',t.name),h('small','',eta(freight(g.state,from,t).days)));
    button.append(txt);
    button.onclick=()=>{to=t;sync();};
    buttons.push(button);targets.append(button);
  }
  for(const offer of stock) {
    const c=CREATURES[offer.id];
    const row=h('div','cargo-row');
    const icon=h('button','slot','<img alt="" src="'+creaturePortrait(c.id)+'">');
    icon.title=c.name;
    icon.setAttribute('aria-label','Inspect '+c.name);
    bindDetails(icon,()=>inspectCreature(c.id));
    icon.onclick=()=>inspectCreature(c.id);
    const label=h('span','',c.plural+'<small>'+costHtml(c.cost)+'</small>');
    const input=h('input');
    input.type='range';input.min='0';input.max=String(offer.stock);input.value='0';
    input.setAttribute('aria-label',c.plural);
    const num=h('output','','0 / '+offer.stock);
    const update=()=>{num.textContent=input.value+' / '+offer.stock;sync();};
    input.oninput=update;
    const max=h('button','btn small','Max');
    max.onclick=()=>{input.value=input.value===input.max?'0':input.max;update();};
    inputs.push(input);
    row.append(icon,label,input,num,max);
    manifest.append(row);
  }
  if(!stock.length) manifest.append(h('p','muted','No recruits left this week.'));
  function set(fill:boolean) {
    const stacks=fill ? fillCaravan(g,from,to) : [];
    inputs.forEach((input,i)=>{
      input.value=String(stacks.find(t=>t.id===stock[i].id)?.n??0);
      input.dispatchEvent(new Event('input'));
    });
    sync();
  }
  select.onclick=()=>set(true);reset.onclick=()=>set(false);
  select.disabled=reset.disabled=!stock.length;
  const invoice=h('span');
  invoice.append(total,details);
  footer.append(select,reset,invoice,send);
  body.append(targets,manifest,footer);
  sync();
  return dialog<boolean>({title:'Caravan from '+from.name,body,wide:true,escape:false,
    buttons:[{label:'Cancel',value:false}],onOpen:done=>{
      send.onclick=()=>{
        if(sendCaravan(g,from,to,order())) {
          sfx('pickup');done(true);
        } else sync();
      };
    }});
}
