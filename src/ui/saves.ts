import type { App } from '../app';
import { FACTION_NAMES } from '../game/types';
import { AUTO_SLOTS, SLOT_PREFIX, MAX_FILE, decodeSave } from '../game/saves';
import { h, openModal } from './dialog';
import { sfx } from './audio';
import './saves.css';

function download(name: string, raw: string) {
  const a = h('a');
  a.download =
    (name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/\.json$/i, '')
      .trim() || 'Campaign') + '.json';
  a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// The title screen can browse and export saves without initializing WebGL.
export function saveDialog(mode: 'title'): Promise<string | false>;
export function saveDialog(mode: 'save' | 'load', app: App): Promise<boolean>;
export function saveDialog(mode: 'save' | 'load' | 'title', app?: App): Promise<boolean | string> {
  return new Promise((resolve) => {
    const saving = mode === 'save';
    const box = h('section', 'modal save-library');
    const title = saving ? 'Save game' : mode === 'title' ? 'Load Game' : 'Load game';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', title);
    const close = openModal(box, mode === 'title' ? 'campaign-load' : '');
    const form = h('form', 'save-form');
    const name = h('input');
    name.maxLength = 60;
    name.placeholder = 'Save name';
    name.setAttribute('aria-label', 'Save name');
    const list = h('div', 'save-list');
    const status = h('div', 'save-status');
    status.setAttribute('role', 'status');
    const actions = h('div', 'modal-buttons');
    const cancel = h('button', 'btn', mode === 'title' ? '‹ Back' : 'Cancel');
    const file = h('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    const finish = (ok: boolean | string = false) => {
      close();
      resolve(ok);
    };
    cancel.onclick = () => finish();
    const confirm = h('div', 'save-confirm');
    confirm.hidden = true;
    const question = h('div');
    const yes = h('button', 'btn primary');
    const no = h('button', 'btn', 'Back');
    confirm.append(question, yes, no);
    no.onclick = () => {
      confirm.hidden = true;
      form.hidden = list.hidden = actions.hidden = false;
      (saving ? name : cancel).focus();
    };
    function ask(text: string, label: string, action: () => void) {
      form.hidden = list.hidden = actions.hidden = true;
      status.textContent = '';
      question.textContent = text;
      yes.textContent = label;
      yes.onclick = () => {
        no.click();
        action();
      };
      confirm.hidden = false;
      no.focus();
    }
    function load(raw: string) {
      const saved = decodeSave(raw);
      if (!saved) {
        status.textContent = 'Invalid or incompatible save file.';
        return;
      }
      if (mode === 'title') return finish(raw);
      const run = () => {
        if (!app?.loadGame(raw)) {
          status.textContent = 'Could not load this game.';
          return;
        }
        sfx('click');
        finish(true);
      };
      ask(
        'Load ' +
          (saved.state.map.name ?? 'campaign') +
          ' · Day ' +
          saved.state.day +
          '? Unsaved progress will be lost.',
        'Load',
        run,
      );
    }
    function save() {
      if (!app) return;
      const title = name.value.trim();
      if (!title) {
        status.textContent = 'Enter a name.';
        name.focus();
        return;
      }
      if (title.toLowerCase() === 'autosave') {
        status.textContent = 'Choose another name. Autosave is reserved.';
        return;
      }
      const key = SLOT_PREFIX + title;
      const store = () => {
        try {
          localStorage.setItem(key, app.snapshot());
          app.hud.log('Game saved.');
          sfx('click');
          finish(true);
        } catch {
          status.textContent = 'Storage full or unavailable. Use Download file.';
        }
      };
      try {
        if (localStorage.getItem(key) !== null) ask('Replace “' + title + '”?', 'Replace', store);
        else store();
      } catch {
        status.textContent = 'Browser storage unavailable. Use Download file.';
      }
    }
    function refresh() {
      list.replaceChildren();
      try {
        const keys = Object.keys(localStorage).filter((key) => key.startsWith(SLOT_PREFIX));
        if (!saving) keys.unshift(...AUTO_SLOTS.filter((k) => localStorage.getItem(k)));
        const rows = keys
          .map((key) => {
            const raw = localStorage.getItem(key)!;
            const saved = decodeSave(raw);
            return { key, raw, saved, order: AUTO_SLOTS.includes(key) ? AUTO_SLOTS.indexOf(key) : AUTO_SLOTS.length };
          })
          .sort((a, b) => a.order - b.order || (b.saved?.savedAt ?? 0) - (a.saved?.savedAt ?? 0));
        for (const { key, raw, saved, order } of rows) {
          const auto = order < AUTO_SLOTS.length;
          const label = auto ? ['Autosave', 'Previous save', 'Older save'][order] : key.slice(SLOT_PREFIX.length);
          const row = h('div', 'save-row');
          const choose = h('button', 'btn save-entry');
          const heading = h('b');
          heading.textContent = (auto ? '↻ ' : '') + label;
          const caption = h('span', 'save-caption');
          const details = h('small');
          caption.append(heading, details);
          if (saved) {
            const { map, players, day, difficulty } = saved.state;
            const faction = players[0].faction;
            const icon = h('i', 'faction-choice save-emblem ' + faction);
            icon.setAttribute('aria-hidden', 'true');
            const date = h('time');
            const shortDate = saved.savedAt ? new Date(saved.savedAt) : null;
            if (shortDate) {
              date.dateTime = shortDate.toISOString();
              date.textContent = shortDate.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
            }
            details.textContent = [
              map.name ?? 'Campaign',
              FACTION_NAMES[faction],
              ['Easy', 'Normal', 'Hard'][difficulty],
            ].join(' · ');
            caption.append(date);
            choose.append(icon, caption, h('strong', 'save-day', 'Day ' + day));
          } else {
            details.textContent = 'Incompatible save';
            choose.append(caption);
          }
          choose.disabled = !saved && !saving;
          choose.onclick = () => {
            if (saving) {
              name.value = label;
              name.select();
            } else load(raw);
          };
          row.append(choose);
          if (saved) {
            const exportBtn = h('button', 'btn small', '↓');
            exportBtn.title = 'Download ' + label;
            exportBtn.setAttribute('aria-label', exportBtn.title);
            exportBtn.onclick = () => download(label, raw);
            row.append(exportBtn);
          }
          if (!auto) {
            const remove = h('button', 'btn small', '×');
            remove.title = 'Delete ' + label;
            remove.setAttribute('aria-label', remove.title);
            remove.onclick = () =>
              ask('Delete “' + label + '”?', 'Delete', () => {
                try {
                  localStorage.removeItem(key);
                  refresh();
                } catch {
                  status.textContent = 'Could not delete this save.';
                }
              });
            row.append(remove);
          }
          list.append(row);
        }
        if (!rows.length && !saving) status.textContent = 'No saves in this browser.';
      } catch {
        status.textContent = 'Browser storage unavailable. Use a file.';
      }
    }

    if (saving && app) {
      const state = app.game.state;
      name.value = (state.map.name ?? 'Campaign') + ' - Day ' + state.day;
      const submit = h('button', 'btn primary', 'Save in browser');
      submit.type = 'submit';
      form.onsubmit = (e) => {
        e.preventDefault();
        save();
      };
      form.append(name, submit);
      const exportBtn = h('button', 'btn', '↓ Download file');
      exportBtn.onclick = () => {
        if (!name.value.trim()) {
          name.focus();
          status.textContent = 'Enter a name.';
          return;
        }
        download(name.value.trim(), app.snapshot());
        status.textContent = 'Download requested.';
      };
      actions.append(exportBtn);
    } else {
      const importBtn = h('button', 'btn primary', '↑ Load file');
      importBtn.onclick = () => file.click();
      file.onchange = async () => {
        const selected = file.files?.[0];
        file.value = '';
        if (!selected) return;
        if (selected.size > MAX_FILE) {
          status.textContent = 'Save file exceeds 4 MB.';
          return;
        }
        try {
          const raw = await selected.text();
          if (box.isConnected) load(raw);
        } catch {
          status.textContent = 'Could not read this file.';
        }
      };
      actions.append(file, importBtn);
    }
    actions.append(cancel);
    box.append(h('div', 'modal-title', title), form, list, confirm, status, actions);
    box.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirm.hidden) finish();
        else no.click();
      }
      if (e.key === 'Tab') {
        const items = [...box.querySelectorAll<HTMLElement>('button:not(:disabled),input')].filter(
          (el) => el.offsetWidth,
        );
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && e.target === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && e.target === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    refresh();
    if (saving) {
      name.focus();
      name.select();
    } else
      (
        list.querySelector<HTMLButtonElement>('.save-entry:not(:disabled)') ??
        actions.querySelector('button') ??
        cancel
      ).focus();
  });
}
