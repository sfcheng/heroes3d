import { artifactFrame, artifactSheet } from '../art/artifacts';
import { ARTIFACTS } from '../data/heroes';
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

export function artifactButton(id: string) {
  const item = ARTIFACTS[id];
  const button = h('button', 'artifact-item', `${artifactIcon(id)}
    <span>${item.name}<small>${item.desc}</small></span><i aria-hidden="true">i</i>`);
  const inspect = async () => {
    await showArtifact(id);
    button.focus();
  };
  bindDetails(button, () => showArtifact(id));
  button.onclick = inspect;
  return button;
}

export function showArtifact(id: string, finder?: string) {
  const item = ARTIFACTS[id];
  const effects = (['atk','def','sp','kn','luck','morale','move'] as const)
    .filter(k => item[k])
    .map(k => upgradeIcon(k === 'morale' ? 'leadership' : k === 'move' ? 'logistics' : k));
  const body = h('div', 'artifact-view', `
    <div class="artifact-display">${artifactIcon(id)}</div>
    ${finder ? `<h3>${item.name}</h3>` : ''}
    <div class="artifact-effects">${effects.join('')}${item.desc}</div>`);
  if (finder) {
    const name = h('small');
    name.textContent = finder;
    body.append(name);
  }
  return dialog<void>({
    title: finder ? 'Artifact found' : item.name, body, escape: undefined,
    buttons: [{label: finder ? 'Continue' : 'Close', value: undefined, primary: true}],
  });
}
