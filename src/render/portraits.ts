import url from '../art/portraits.webp';

// Cell order belongs to the artwork, independent of recruitment and army sorting.
const ids = [
  'aldric',
  'isolde',
  'marcus',
  'elira',
  'vorgath',
  'xhara',
  'malzeth',
  'nyssa',
  'peasant',
  'archer',
  'footman',
  'griffin',
  'priest',
  'cavalier',
  'angel',
  'imp',
  'demon',
  'hellhound',
  'succubus',
  'charger',
  'pitfiend',
  'devil',
  'wolf',
  'golem',
  'dragon',
];
const sheet = new Image();
sheet.src = url;
await sheet.decode();
const cache = new Map<string, string>();

function portrait(id: string) {
  let src = cache.get(id);
  if (!src) {
    const i = ids.indexOf(id);
    if (i < 0) throw new Error('Unknown portrait ' + id);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    const cell = sheet.naturalWidth / 5;
    // Inset a few pixels to avoid sampling adjacent cells.
    ctx.drawImage(sheet, (i % 5) * cell + 4, Math.floor(i / 5) * cell + 4, cell - 8, cell - 8, 0, 0, 240, 240);
    src = canvas.toDataURL('image/webp', 0.94);
    cache.set(id, src);
  }
  return src;
}

export const creaturePortrait = portrait;
export const heroPortrait = (defId: string, _color: number) => portrait(defId);
