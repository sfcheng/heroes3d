import type { App } from '../app';
import { clamp } from '../core/util';
import { landmarks, layers, type Landmark, type Layer } from '../game/atlas';
import { D_TREE, terrainInk, T_MOUNTAIN,T_ROAD,T_WATER,playerColorName, type GameState } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { artifactIcon } from './artifacts';
import { dialog, h, hex } from './dom';
import { mineIcon, townIcon } from './illustrations';
import './atlas.css';

const ink = {Armies:'#f6d883',Travel:'#7be5f4',Economy:'#a6ea9a',Treasures:'#ffbc67'};

// Render only scouted terrain. Relief, treelines and roads stay in a cached layer while panning.
function relief(s:GameState,level:number) {
  const {w,terrain,tileH,decor}=s.map, seen=s.players[0].explored;
  const base=h('canvas');
  const scale=12;
  base.width=base.height=w*scale;
  const ctx=base.getContext('2d')!;
  ctx.scale(scale,scale);
  const start=level*w*w;
  const end=start+w*w;
  const color=level?'#343044':'#163246';
  const gradient=ctx.createRadialGradient(w*.5,w*.5,0,w*.5,w*.5,w*.67);
  gradient.addColorStop(0,color);
  gradient.addColorStop(1,'#07101a');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,w,w);
  ctx.strokeStyle='#adecfa11';
  ctx.lineWidth=.07;
  for(let i=0;i<w;i+=8) {
    ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,w);ctx.moveTo(0,i);ctx.lineTo(w,i);ctx.stroke();
  }
  for(let i=start;i<end;i++) {
    if(!seen[i]) continue;
    const t=terrain[i],x=i%w+.5,y=Math.floor((i-start)/w)+.5;
    ctx.fillStyle=t===T_MOUNTAIN ? (level?'#39364d':'#866e56') : t===T_WATER ? (level?'#238280':'#236692') :
      t===T_ROAD ? (level?'#79717d':'#96804b') : decor[i]===D_TREE ? '#2a573b' : terrainInk[t];
    ctx.beginPath();ctx.arc(x,y,.765,0,Math.PI*2);ctx.fill();
    const contrast=clamp((tileH[i]-.32)*.36 + .045*Math.cos(i*3.9),-.3,.25);
    ctx.fillStyle=contrast>0?'rgba(255,236,190,'+contrast+')':'rgba(0,0,16,'+(-contrast)+')';
    ctx.fill();
    if(t===T_MOUNTAIN || decor[i]===D_TREE) {
      const tree=decor[i]===D_TREE;
      ctx.fillStyle=tree?'#1c412c':level?'#151729':'#463b34';
      ctx.beginPath();ctx.moveTo(x-.49,y+.35);ctx.lineTo(x,y-.6);ctx.lineTo(x+.5,y+.35);ctx.fill();
      ctx.fillStyle=tree?'#66904a':'#ebdbbdaf';
      ctx.beginPath();ctx.moveTo(x-.47,y+.3);ctx.lineTo(x,y-.6);ctx.lineTo(x,y-.17);ctx.fill();
    }
  }
  ctx.lineCap='round';
  ctx.strokeStyle='#f7d597';ctx.lineWidth=.33;ctx.beginPath();
  for(let i=start;i<end;i++) if(seen[i]&&terrain[i]===T_ROAD) {
    for(const d of [1,w,w-1,w+1]) {
      const j=i+d;
      if(j>=end || !seen[j] || terrain[j]!==T_ROAD || Math.abs(j%w-i%w)>1) continue;
      ctx.moveTo(i%w+.5,Math.floor((i-start)/w)+.5);
      ctx.lineTo(j%w+.5,Math.floor((j-start)/w)+.5);
    }
  }
  ctx.stroke();
  return base;
}

export async function atlas(app:App) {
  const g=app.game,s=g.state,w=s.map.w;
  const body=h('div','atlas-board'), map=h('div','atlas-map'),tools=h('div','atlas-tools');
  const canvas=h('canvas');
  canvas.width=canvas.height=1200;
  canvas.setAttribute('aria-label','Explored terrain. Select a location in the list or click the map.');
  const ctx=canvas.getContext('2d')!;
  const panel=h('div','atlas-panel'), filters=h('div','atlas-filters'), list=h('div','atlas-sites');
  const focus=h('button','btn','Locate'), plan=h('button','btn primary','Plan route');
  const commands=h('div','atlas-commands');
  commands.append(focus,plan);
  const selectedName=h('strong');
  panel.append(filters,list,selectedName,commands);
  map.append(canvas,tools);
  body.append(map,panel);
  const lands=new Map<number,HTMLCanvasElement>();
  let level=app.adv.level, zoom=1, cx=.5, cy=.5;
  let sites:Landmark[]=[], selection:Landmark|undefined;
  let filter:Layer|'All'='All';
  const layer=h('button','btn small');
  layer.hidden=s.map.levels!==2;
  const percent=h('button','btn small');
  const progress=h('span');
  const plus=h('button','btn small','+'),minus=h('button','btn small','−');
  plus.setAttribute('aria-label','Zoom in');minus.setAttribute('aria-label','Zoom out');
  tools.append(layer,progress,minus,percent,plus);
  const px=(x:number)=>((x+.5)/w-cx)*zoom*600+300;
  const py=(y:number)=>((y%w+.5)/w-cy)*zoom*600+300;
  const badge=(site:Landmark)=>site.owner!==undefined&&site.owner>=0?hex(s.players[site.owner].color):ink[site.layer];
  function draw() {
    const margin=.5/zoom;
    cx=clamp(cx,margin,1-margin);cy=clamp(cy,margin,1-margin);
    if(!lands.has(level)) lands.set(level,relief(s,level));
    ctx.setTransform(2,0,0,2,0,0);
    ctx.drawImage(lands.get(level)!,300-cx*zoom*600,300-cy*zoom*600,600*zoom,600*zoom);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 16px Segoe UI Symbol, sans-serif';
    const marker=(site:Landmark)=>{
      const x=px(site.x),y=py(site.y);
      const radius=site===selection ? 15 : site.town || site.hero ? 12 : 9;
      ctx.fillStyle='#0c151e';ctx.strokeStyle=site===selection?'#fff0ab':badge(site);
      ctx.lineWidth=site===selection ? 3 : 1.5;
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle=site.owner!==undefined&&site.owner>=0 ? '#fff6d4' : badge(site);
      ctx.fillText(site.mark,x,y+.5);
    };
    for(let i=sites.length-1;i>=0;i--) marker(sites[i]);
    if(selection) marker(selection);
    percent.textContent=Math.round(zoom*100)+'%';
    percent.title='Reset view';
    minus.disabled=zoom===1;plus.disabled=zoom===5;
  }
  function select(site?:Landmark,recenter=false) {
    selection=site;
    selectedName.textContent=site ? site.name+' · '+(site.x+1)+', '+(site.y%w+1) : 'Select a location';
    focus.disabled=!site;
    plan.disabled=!site?.canPlan || !app.hero || (app.hero.x===site.x&&app.hero.y===site.y);
    if(site && recenter) {cx=(site.x+.5)/w;cy=(site.y%w+.5)/w;}
    Array.from(list.children).forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(sites[i]===site));
      if(sites[i]===site && !recenter) b.scrollIntoView({block:'nearest'});
    });
    draw();
  }
  function rebuild() {
    layer.textContent=level?'Depths ⇅':'Surface ⇅';
    const start=level*w*w;
    const explored=g.human.explored.slice(start,start+w*w).reduce((a,b)=>a+b,0);
    progress.textContent=Math.floor(explored*100/(w*w))+'% explored';
    sites=landmarks(s,0,level).filter(site=>filter==='All'||site.layer===filter);
    list.replaceChildren();
    for(const site of sites) {
      const owner=site.owner!==undefined && site.owner>=0 ? s.players[site.owner] : undefined;
      const button=h('button','atlas-site');
      if(site.hero) button.innerHTML='<img alt="" src="'+heroPortrait(site.hero,owner!.color)+'">';
      else if(site.town) button.innerHTML=townIcon(s.towns.find(t=>t.id===site.town)!);
      else if(site.art) button.innerHTML=artifactIcon(site.art);
      else if(site.resource) button.innerHTML=mineIcon(site.resource);
      else if(site.troop) button.innerHTML='<img alt="" src="'+creaturePortrait(site.troop)+'">';
      else button.append(h('i','',site.mark));
      button.style.borderLeftColor=badge(site);
      const text=h('span');
      text.append(h('b','',site.name),h('small','',(owner?playerColorName(owner):site.layer)+' · '+(site.x+1)+', '+(site.y%w+1)));
      button.append(text);
      button.onclick=()=>select(site,true);
      list.append(button);
    }
    if (!sites.length) list.append(h('p','muted','No known sites'));
    list.scrollTop=0;
    select();
  }
  for(const id of ['All',...layers] as const) {
    const b=h('button','btn small',id);
    b.setAttribute('aria-pressed',String(filter===id));
    b.onclick=()=>{
      filter=id;
      for(const el of filters.children) el.setAttribute('aria-pressed',String(el===b));
      rebuild();
    };
    filters.append(b);
  }
  layer.onclick=()=>{level=1-level;zoom=1;rebuild();};
  const magnify=(factor:number,x=.5,y=.5)=>{
    const next=clamp(zoom*factor,1,5);
    cx+=(x-.5)*(1/zoom-1/next);cy+=(y-.5)*(1/zoom-1/next);
    zoom=next;
    draw();
  };
  plus.onclick=()=>magnify(1.5);
  minus.onclick=()=>magnify(1/1.5);
  percent.onclick=()=>{zoom=1;draw();};
  canvas.onwheel=e=>{
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    magnify(e.deltaY > 0 ? .8 : 1.25,(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
  };
  let drag:{x:number;y:number;cx:number;cy:number}|undefined;
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,cx,cy};
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    const r=canvas.getBoundingClientRect();
    cx=drag.cx-(e.clientX-drag.x)/r.width/zoom;
    cy=drag.cy-(e.clientY-drag.y)/r.height/zoom;
    draw();
  };
  canvas.onpointercancel=()=>{drag=undefined;};
  canvas.onpointerup=e=>{
    const down=drag;drag=undefined;
    if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;
    const r=canvas.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    const d=(a:Landmark)=>Math.hypot(px(a.x)-x*600,py(a.y)-y*600);
    const matches=sites.filter(a=>d(a)<=13).sort((a,b)=>d(a)-d(b));
    if(matches.length) {
      const prev=selection ? matches.indexOf(selection) : -1;
      select(matches[(prev+1)%matches.length]);
      return;
    }
    const at=(f:number,c:number)=>clamp(Math.floor(((f-.5)/zoom+c)*w),0,w-1);
    const tx=at(x,cx),ty=at(y,cy)+level*w;
    const visible=g.human.explored[ty*w+tx];
    select({x:tx,y:ty,name:visible?'Waypoint':'Unexplored',layer:'Travel',mark:'✦',canPlan:!!visible});
  };
  rebuild();
  const result=await dialog<'focus'|'plan'|undefined>({title:s.map.name ?? 'World map',body,wide:true,escape:undefined,
    buttons:[{label:'Close',value:undefined}],onOpen:done=>{
      focus.onclick=()=>done('focus');
      plan.onclick=()=>done('plan');
    }});
  if (!selection || !result) return;
  if(result==='plan') app.previewSite(selection);
  else app.locate(selection.x,selection.y);
}
