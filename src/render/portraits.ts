import url from '../art/portraits.webp';
import elites from '../art/elite.webp';
import { eliteIds } from '../data/promotions';
import champions from '../art/champions.webp';
import sylvan from '../art/sylvan.webp';
import necropolis from '../art/necropolis.webp';
import academy from '../art/academy.webp';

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
const cells = new Map<string, { sheet: HTMLImageElement; cols: number; rows: number; i: number }>();
async function atlas(src: string, names: string[], cols = 5, rows = 5) {
  const sheet = new Image();
  sheet.src = src;
  names.forEach((id, i) => cells.set(id, { sheet, cols, rows, i }));
  await sheet.decode();
}
await Promise.all([
  atlas(elites, eliteIds, 7, 5),
  atlas(url, ids),
  atlas(champions, ['oswin','brielle','rowan','samira','galen','tessa','rhaz','velka','karn','ilyra','azrek','sereth'], 4, 3),
  atlas(sylvan, [
    'aerin','orren','naia','finnian','eira','bram','liora','talren','maelin','sylas',
    'sprite','longbow','timberwolf','druid','pegasus','treant','emerald',
  ]),
  atlas(necropolis, [
    'vesper','mordren','zora','lucan','veyla','ossian','carmine','damar','neris','varro',
    'skeleton','zombie','ghost','vampire','lich','dreadknight','bonewyrm',
  ]),
  atlas(academy, [
    'farid','zahra','idris','amara','rafi','soraya','tarek','pippa','azul','mira',
    'gremlin','gargoyle','bronze','mage','djinn','moonfang','titan',
  ]),
]);
const cache = new Map<string, string>();

function portrait(id: string) {
  let src = cache.get(id);
  if (!src) {
    const entry = cells.get(id);
    if (!entry) throw new Error('Unknown portrait ' + id);
    const { sheet, cols, rows, i } = entry;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    const w = sheet.naturalWidth / cols, h = sheet.naturalHeight / rows;
    // Inset a few pixels to avoid sampling adjacent cells.
    ctx.drawImage(sheet, (i % cols) * w + 4, Math.floor(i / cols) * h + 4, w - 8, h - 8, 0, 0, 240, 240);
    src = canvas.toDataURL('image/webp', 0.94);
    cache.set(id, src);
  }
  return src;
}

export const creaturePortrait = portrait;
export const heroPortrait = (defId: string, _color: number) => portrait(defId);
