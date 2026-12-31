import { artifactFrame, artifactSheet } from '../art/artifacts';
import { ARTIFACTS, SLOT_NAMES } from '../data/heroes';
import { piecesHeld, setOf } from '../game/relics';
import { bindDetails, dialog, h } from './dom';
import { upgradeIcon } from './illustrations';
import './artifacts.css';

export function artifactIcon(id: string) {
  const {x, y, size} = artifactFrame(id);
  const {naturalWidth: w, naturalHeight: h} = artifactSheet;
  return `<i class="artifact-art" aria-hidden="true" style="background-image:url('${artifactSheet.src}');
    background-size:${100*w/size}% ${100*h/size}%;
    background-position:${100*x/(w-size)}% ${100*y/(h-size)}%"></i>`;
}

export function artifactButton(id: string,items:string[],active=true) {
  const item = ARTIFACTS[id];
  const button = h('button', 'artifact-item', `${artifactIcon(id)}
    <span>${item.name}<small>${item.desc}</small></span><i aria-hidden="true">i</i>`);
  const inspect = async () => {
    await showArtifact(id,undefined,items,active);
    button.focus();
  };
  bindDetails(button, () => showArtifact(id,undefined,items,active));
  button.onclick = inspect;
  return button;
}

export function showArtifact(id: string, finder?: string,items:string[]=[id],active=items.includes(id)) {
  const item = ARTIFACTS[id];
  const effects = (['atk','def','sp','kn','luck','morale','move'] as const)
    .filter(k => item[k])
    .map(k => upgradeIcon(k === 'morale' ? 'leadership' : k === 'move' ? 'logistics' : k));
  const body = h('div', 'artifact-view', `
    <div class="artifact-display">${artifactIcon(id)}</div>
    ${finder ? `<h3>${item.name}</h3>` : ''}
    <b>${SLOT_NAMES[item.slot]} · ${active?'Equipped':'Backpack'}</b>
    <div class="artifact-effects">${effects.join('')}${item.desc}</div>`);
  if (finder) {
    const name = h('small');
    name.textContent = finder;
    body.append(name);
  }
  const set=setOf(id),n=piecesHeld(items,set);
  const group=h('div','relic-set');
  group.append(h('b','',set.name+' · '+n+'/3'));
  const strip=h('div','set-pieces');
  const readout=h('small','','Select a piece');
  for (const piece of set.pieces) {
    const held=items.includes(piece);
    const icon=h('button',held?'owned':'',artifactIcon(piece));
    const info=ARTIFACTS[piece];
    icon.title=info.name+' · '+info.desc+(held?' · Equipped':' · Not equipped');
    icon.setAttribute('aria-label',icon.title);
    icon.onfocus=icon.onmouseenter=icon.onclick=()=>{readout.textContent=icon.title;};
    strip.append(icon);
  }
  group.append(strip,readout,h('span',n>=2?'ok':'muted','2 · '+set.pairLabel),h('span',n>=3?'ok':'muted','3 · '+set.fullLabel));
  body.append(group);
  return dialog<void>({
    title: finder ? 'Artifact found' : item.name, body, escape: undefined,
    buttons: [{label: finder ? 'Continue' : 'Close', value: undefined, primary: true}],
  });
}
