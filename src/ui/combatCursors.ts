import type { SpellDef } from '../data/spells';

// Artwork starts at the tip and extends down. Give rotating blades clearance
// on all sides and move the browser hotspot with the tip.
export function cursor(label: string, art: string, fallback = 'crosshair', heading?: number) {
  const rotating = heading !== undefined;
  const size = rotating ? 52 : 40;
  const view = rotating ? 64 : 48;
  const radians = ((heading ?? 0) * Math.PI) / 180;
  const x = rotating ? 32 + 27 * Math.cos(radians) : 3;
  const y = rotating ? 32 + 27 * Math.sin(radians) : 3;
  const hotspot = (v: number) => Math.round((v * size) / view - 0.5);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${view} ${view}">
    <defs>
      <linearGradient id="gold" x2="0" y2="1">
        <stop stop-color="#fffbd1"/><stop offset=".32" stop-color="#ffd76a"/>
        <stop offset=".68" stop-color="#b56014"/><stop offset="1" stop-color="#ffdf76"/>
      </linearGradient>
      <linearGradient id="steel">
        <stop stop-color="#a4c6df"/><stop offset=".46" stop-color="#fff"/>
        <stop offset=".51" stop-color="#56718c"/><stop offset=".84" stop-color="#adcbdf"/><stop offset="1" stop-color="#fff"/>
      </linearGradient>
    </defs>
    <g transform="translate(${x} ${y}) rotate(${rotating ? heading + 90 : -45})" stroke="#1c1011" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" fill="url(#gold)">
      ${art}
    </g>
  </svg>`;
  const src = 'data:image/svg+xml,' + encodeURIComponent(svg);
  return { label, src, css: `url("${src}") ${hotspot(x)} ${hotspot(y)}, ${fallback}` };
}

export type CombatCursor = ReturnType<typeof cursor>;

const sparkle = '<path d="M0 -6 1.5 -1.5 5 0 1.5 1.5 0 6 -1.5 1.5 -5 0 -1.5 -1.5Z" fill="#fffad4" stroke-width="1.2"/>';
function sword(hero = false) {
  return `
    <path fill="#8e341e" d="M-3 33H3V49H-3Z"/>
    <path stroke="#ffcf76" stroke-width="1.6" d="M-2 38 2 40M-2 42 2 44"/>
    <path d="M0 45 5 50 0 55 -5 50Z"/>
    <path fill="${hero ? '#f3a328' : 'url(#steel)'}" d="M0 0 5.5 11 5 28 3 34H-3L-5 28 -5.5 11Z"/>
    <path fill="${hero ? '#fff7b7' : '#fff'}" stroke="none" d="M0 4V31L-3.9 27 -4.2 12Z"/>
    <path stroke="${hero ? '#974016' : '#36506c'}" stroke-width="1.3" d="M0 17V29"/>
    ${
      hero
        ? `<path d="M-3 35Q-17 32 -21 18L-11 23 -8 20 -4 29H4L8 20 11 23 21 18 Q17 32 3 35Z"/>
      <path stroke="#fffae2" stroke-width="2" d="M-16 23 -8 29M16 23 8 29"/>
      <g transform="translate(10 14)">${sparkle}</g>`
        : ''
    }
    <path d="M-16 29 -12 27 -9 31 -4 31 0 28 4 31 9 31 12 27 16 29 12 36 5 35 0 39 -5 35 -12 36Z"/>
    <path d="M0 29 4 33 0 37 -4 33Z" stroke-width="1.5" fill="${hero ? '#49e5fc' : '#fa3c29'}"/>
    <path d="M-1 32 0 31" stroke="#fff" stroke-width="1.4"/>`;
}

// The upper-left blade tip is the hotspot, matching other attack cursors.
export const battleCursor = cursor('Battle required',
  `<g transform="rotate(90 0 27)">${sword()}</g>${sword()}`);

const bow = `
  <path d="M-26 29 0 46 26 29" fill="none" stroke-width="3.4"/>
  <path d="M-26 29 0 46 26 29" fill="none" stroke="#fff7d1" stroke-width="1.4"/>
  <path d="M-26 31 -25 24Q-21 26 -16 20Q-10 14 0 15Q10 14 16 20Q21 26 25 24L26 31Q20 33 13 26Q9 22 0 22Q-9 22 -13 26Q-20 33 -26 31Z"/>
  <path d="M-19 26Q-11 17 0 18Q11 17 19 26" stroke="#834615" fill="none" stroke-width="2"/>
  <path d="M-4 15H4V23H-4Z" fill="#914126" stroke-width="1.5"/>
  <path d="M0 9V50" stroke-width="6"/>
  <path d="M0 9V50" stroke="#ffe1a0" stroke-width="2.5"/>
  <path fill="url(#steel)" d="M0 0 7 15 0 12 -7 15Z"/>
  <path fill="#4ee99c" d="M0 41 6 35 6 46 0 53 -6 46 -6 35Z"/>
  <path d="M0 41V51" stroke-width="1.5"/>`;

function staff(head: string) {
  return `
    <path fill="#582b61" d="M-3 24H3L2 51 0 55 -2 51Z"/>
    <path stroke="#ffdc78" stroke-width="2" d="M0 30V49"/>
    <path d="M-5 44 0 47 5 44 3 51 0 54 -3 51Z"/>
    <path d="M-13 14Q-12 23 0 23Q12 23 13 14Q16 25 5 29L4 34H-4L-5 29Q-16 25 -13 14Z"/>
    ${head}
    <g transform="translate(14 21)">${sparkle}</g>
    <g transform="translate(-12 29) scale(.72)">${sparkle}</g>`;
}

// Cache a bounded set of orientations as the camera orbits the field.
const blades = new Map<number, CombatCursor>();
export function meleeCursor(angle: number) {
  const degrees = (Math.round((angle * 36) / Math.PI) * 5 + 360) % 360;
  if (!blades.has(degrees)) blades.set(degrees, cursor('Melee attack', sword(), 'crosshair', degrees));
  return blades.get(degrees)!;
}

export const attacks = {
  ranged: cursor('Ranged attack', bow),
  distant: cursor('Long shot', bow + `
    <g transform="translate(0 45) rotate(45)">
      <circle r="11" fill="#641e12" stroke="#ffcb67" stroke-width="2"/>
      <path d="M-5 -6H5V0H9L0 8L-9 0H-5Z" fill="#ffdc83" stroke="none"/>
    </g>`),
  hero: cursor('Hero strike', sword(true)),
  magic: cursor(
    'Magic attack',
    staff(`
    <path d="M0 0 10 13 6 20 0 24 -6 20 -10 13Z" fill="#1d95fc"/>
    <path d="M0 3 -8 13 -4 18Z" fill="#92faff" stroke="none"/>
    <path d="M0 22 8 13 4 19Z" fill="#292684" stroke="none"/>
    <path d="M2 6 -5 15H0L-2 21 6 11H1Z" stroke="none" fill="#fff"/>`),
  ),
  dark: cursor(
    'Dark magic',
    staff(`
    <path d="M0 0 4 8Q12 9 10 18L0 25 -10 18Q-12 9 -4 8Z" fill="#a947ff"/>
    <path d="M-8 15Q0 5 8 15Q0 25 -8 15Z" fill="#ffedff" stroke-width="1.2"/>
    <path d="M0 10 2.6 15 0 20 -2.6 15Z" fill="#36124f" stroke="none"/>`),
  ),
  area: cursor(
    'Area spell',
    staff(`
    <path d="M0 0Q-2 8 6 12L8 7Q17 22 0 25Q-14 24 -10 10L-7 14Q-8 6 0 0Z" fill="#ff4c15"/>
    <path d="M-2 10Q-2 16 4 17L6 14Q9 21 0 23Q-9 22 -2 10Z" fill="#ffea68" stroke="none"/>`),
  ),
  support: cursor(
    'Friendly spell',
    staff(`
    <path d="M0 0 7 8Q13 17 0 25Q-13 17 -7 8Z" fill="#42ffbb"/>
    <g transform="translate(0 16) rotate(45)">
      <circle r="10" fill="#05844c" stroke="#fff4b6" stroke-width="1.6"/>
      <path d="M0 -5V5M-5 0H5" stroke="#fff" stroke-width="4" stroke-linecap="square"/>
    </g>`),
  ),
  blocked: cursor(
    'Invalid target',
    `
    <path d="M0 0 10 22 0 18 -10 22Z" fill="url(#steel)"/>
    <circle cy="35" r="13" fill="#fd5340"/>
    <circle cy="35" r="8" fill="#381e2b" stroke="#fff1c1" stroke-width="1.3"/>
    <path d="M0 26V44" stroke="#fd5340" stroke-width="4"/>`,
    'not-allowed',
  ),
};

export function spellCursor(spell: SpellDef) {
  if (spell.kind === 'heal' || spell.kind === 'buff') return attacks.support;
  if (spell.kind === 'debuff' || spell.id === 'meteor') return attacks.dark;
  return spell.kind === 'area' ? attacks.area : attacks.magic;
}
