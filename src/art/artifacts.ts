import sheet from './artifacts.webp';

// Per-item square bounds isolate the transparent silhouettes, including
// the banner finial and the protruding knuckles on the gauntlets.
const frames: Record<string, [number, number, number]> = {
  sword: [9, 0, 358], shield: [366, 0, 358], helm: [730, 0, 350], wand: [1090, 0, 358],
  boots: [3, 353, 358], coin: [367, 359, 350], banner: [726, 350, 358], ring: [1090, 355, 358],
  amulet: [0, 710, 358], gauntlets: [357, 715, 360], mail: [724, 712, 360], tome: [1086, 715, 360],
};

export const artifactSheet = new Image();
artifactSheet.src = sheet;
await artifactSheet.decode();

export function artifactFrame(id: string) {
  const [x, y, size] = frames[id];
  return { x, y, size };
}
