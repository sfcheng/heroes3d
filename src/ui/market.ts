import { marketRate } from '../data/buildings';
import { RES_IDS, RES_NAMES, type Player, type ResId } from '../game/types';
import { h, resIcon } from './dom';
import { sfx } from './audio';

/** One set of exchange controls for town and roadside markets. */
export function marketPanel(
  p: Player,
  exchange: (from: ResId, to: ResId, lots: number) => boolean,
  changed: () => void,
) {
  const body = h('div');
  let give: ResId = 'wood',
    receive: ResId = 'ore',
    lots = 1;
  function render() {
    body.replaceChildren();
    const table = h('div', 'market');
    const { give: cost, receive: yieldPerLot } = marketRate(give, receive);
    const max = Math.floor(p.res[give] / cost);
    lots = Math.min(max, Math.max(1, lots));
    function choices(label: string, source: boolean) {
      const group = h('div', 'market-choices');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      for (const id of RES_IDS) {
        const button = h(
          'button',
          'btn',
          resIcon(id) + '<small>' + RES_NAMES[id] + '</small><b>' + p.res[id] + '</b>',
        );
        button.setAttribute('aria-label', label + ' ' + RES_NAMES[id]);
        button.setAttribute('aria-pressed', String(id === (source ? give : receive)));
        button.onclick = () => {
          if (id === (source ? receive : give)) [give, receive] = [receive, give];
          else if (source) give = id;
          else receive = id;
          lots = 1;
          render();
          body.querySelector<HTMLButtonElement>('[aria-label="' + label + ' ' + RES_NAMES[id] + '"]')?.focus();
        };
        group.append(button);
      }
      table.append(h('b', 'market-caption', label), group);
    }
    choices('Give', true);
    choices('Receive', false);
    const controls = h('div', 'market-controls');
    const slider = h('input');
    slider.type = 'range';
    slider.min = max ? '1' : '0';
    slider.max = String(max);
    slider.setAttribute('aria-label', 'Trade quantity');
    const count = h('input');
    count.type = 'number';
    count.min = slider.min;
    count.max = slider.max;
    count.setAttribute('aria-label', 'Lots');
    const all = h('button', 'btn small', 'Max');
    all.disabled = count.disabled = slider.disabled = !max;
    const quote = h('div', 'market-quote');
    quote.setAttribute('aria-live', 'polite');
    const trade = h('button', 'btn primary', 'Trade');
    const update = (n: number) => {
      const valid = Number.isInteger(n) && n > 0 && n <= max;
      if (valid) lots = n;
      trade.disabled = !valid;
      slider.value = String(lots);
      const qty = valid ? n : 1;
      quote.innerHTML = resIcon(give) + cost * qty + ' → ' + resIcon(receive) + yieldPerLot * qty;
      if (!valid) quote.append(h('small', 'err', max ? 'Choose 1–' + max : 'Need ' + cost + ' ' + RES_NAMES[give]));
    };
    count.value = String(lots);
    count.oninput = () => update(count.valueAsNumber);
    slider.oninput = () => {
      count.value = slider.value;
      update(slider.valueAsNumber);
    };
    all.onclick = () => {
      count.value = String(max);
      update(max);
    };
    trade.onclick = () => {
      if (exchange(give, receive, lots)) {
        sfx('pickup');
        changed();
        render();
        // Keep keyboard controls and Escape inside the dialog after replacing its contents.
        const focus =
          body.querySelector<HTMLButtonElement>('.primary:enabled') ??
          body.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
        focus?.focus({ preventScroll: true });
      }
    };
    update(lots);
    controls.append(slider, count, all);
    const footer = h('div', 'market-controls');
    footer.append(quote, trade);
    table.append(controls, footer);
    body.append(table);
  }
  return () => {
    render();
    return body;
  };
}
