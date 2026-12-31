import type { App } from '../app';
import { attackCloseUps, battleSpeed, graphics, rivalMovement, tips } from '../core/preferences';
import { getVolume, getMusicVolume, isMuted, setMuted, setMusicVolume, setVolume, sfx } from './audio';
import { h, dialog } from './dialog';
import './settings.css';

export async function settings(app?: App) {
  const body = h('div', 'preferences');
  function choices<T extends string>(
    label: string,
    pref: { options: readonly T[]; get: () => T; set: (value: T) => void },
    suffix = '',
    update?: () => void,
  ) {
    const group = h('fieldset', '', '<legend>' + label + '</legend>');
    const buttons = h('div', 'choices');
    const refresh = () =>
      [...buttons.children].forEach((el, i) => el.setAttribute('aria-pressed', String(pref.options[i] === pref.get())));
    for (const value of pref.options) {
      const b = h('button', 'btn small', value + suffix);
      b.onclick = () => {
        pref.set(value);
        refresh();
        update?.();
        sfx('click');
      };
      buttons.append(b);
    }
    refresh();
    group.append(buttons);
    body.append(group);
  }
  choices('Graphics', graphics, '', () => app?.engine.applyGraphics());
  choices('Battle speed', battleSpeed, '×');
  choices('Attack close-ups', attackCloseUps);
  choices('Rival movement', rivalMovement);
  choices('First day tips', tips, '', () => app?.hud.update());
  const audio = h('div', 'volume-row');
  const toggle = h('button', 'btn small');
  const slider = h('input');
  slider.type = 'range';
  slider.setAttribute('aria-label', 'Game volume');
  const value = h('output');
  const refresh = () => {
    toggle.textContent = isMuted() ? 'Unmute' : 'Mute';
    slider.value = String(getVolume());
    value.textContent = slider.value + '%';
  };
  toggle.onclick = () => {
    setMuted(!isMuted());
    refresh();
  };
  slider.oninput = () => {
    setVolume(slider.valueAsNumber);
    refresh();
  };
  slider.onchange = () => sfx('click');
  refresh();
  audio.append(toggle, slider, value);
  body.append(audio);
  const music=h('label','volume-row');
  const score=h('input'), amount=h('output');
  score.type='range';
  score.setAttribute('aria-label','Town music');
  score.value=String(getMusicVolume());
  amount.textContent=score.value+'%';
  score.oninput=()=>{setMusicVolume(score.valueAsNumber);amount.textContent=score.value+'%';};
  music.append(h('span','','Music'),score,amount);
  body.append(music);
  await dialog<void>({
    title: 'Settings',
    body,
    escape: undefined,
    buttons: [{ label: 'Done', value: undefined, primary: true }],
  });
}
