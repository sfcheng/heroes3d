import { BLADE, SPRING, WARD, type Rune } from '../game/combat';

// One enamel seal for the formation board, battlefield and guide.
function seal(light: string, base: string, motif: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 100 100">
    <defs>
      <radialGradient id="face"><stop stop-color="${base}"/><stop offset=".8" stop-color="#0d121b"/></radialGradient>
      <linearGradient id="metal" x2=".35" y2="1"><stop stop-color="#fffde8"/><stop offset=".45" stop-color="${light}"/><stop offset=".65" stop-color="${base}"/><stop offset="1" stop-color="${light}"/></linearGradient>
    </defs>
    <circle cx="50" cy="50" r="44" stroke="#100f13" stroke-width="6" fill="url(#face)"/>
    <g fill="none" stroke="url(#metal)"><circle cx="50" cy="50" r="44" stroke-width="4"/>
      <circle cx="50" cy="50" r="38" stroke-width="2" stroke-dasharray="3 4"/></g>
    <g fill="${light}" stroke="#16141b" stroke-width="1.4"><path d="M50 0l6 7-6 7-6-7zM50 86l6 7-6 7-6-7zM0 50l7-6 7 6-7 6zM86 50l7-6 7 6-7 6z"/></g>
    <g fill="url(#metal)" stroke="#fffde8" stroke-linejoin="round" stroke-width="2">${motif}</g>
  </svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export const runes = {
  blade: {
    name: 'Blade', stat: `+${BLADE}% melee`, detail: 'Hold for stronger hits and retaliation.',
    icon: seal('#ffd079', '#e54714', `<g transform="rotate(38 50 50)">
      <path d="M50 12L58 27 55 59H45L42 27Z"/><path d="M50 17V58" stroke="#fff9cd" stroke-width="4"/>
      <path d="M32 55L50 59 68 55 66 63 54 65 53 78 57 82 50 88 43 82 47 78 46 65 34 63Z"/></g>`),
  },
  ward: {
    name: 'Ward', stat: `−${WARD}% shot damage`, detail: 'Protects against enemy shooters while held.',
    icon: seal('#9beaff', '#2473ec', `<path d="M50 18Q62 27 76 28Q78 64 50 81Q22 64 24 28Q38 27 50 18Z"/>
      <path d="M50 27Q61 34 69 34Q68 58 50 72Q32 58 31 34Q39 34 50 27" fill="#12388a"/>
      <path d="M50 31L54 44 65 48 54 52 50 66 46 52 35 48 46 44Z" fill="#e0faff"/>`),
  },
  spring: {
    name: 'Spring', stat: `+${SPRING}% HP once`, detail: 'Move here wounded to heal and raise troops.',
    icon: seal('#acffb7', '#069f61', `<path d="M40 23H60V40H77V60H60V77H40V60H23V40H40Z"/>
      <path d="M50 28V72M28 50H72" stroke="#edffdf" stroke-width="7"/>`),
  },
} satisfies Record<Rune, { name: string; stat: string; detail: string; icon: string }>;
