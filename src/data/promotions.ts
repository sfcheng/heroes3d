import type { CreatureDef, ModelSpec } from './creatures';

// Portrait rows follow this order, independent of town and army sorting.
// Base, elite id, singular, plural, dwelling, trait, gold premium, attack, defense, health, livery, trim.
type Rank = [
  origin: string,
  id: string,
  name: string,
  plural: string,
  dwelling: string,
  trait: string,
  gold: number,
  attack: number,
  defense: number,
  hp: number,
  livery: number,
  trim: number,
];
const ranks: Rank[] = [
  ['peasant', 'levy', 'Militiaman', 'Militiamen', 'Muster Hall', 'steadfast', 10, 1, 2, 2, 0x29539c, 0x775134],
  ['archer', 'marksman', 'Royal Marksman', 'Royal Marksmen', 'Royal Range', 'trueAim', 30, 2, 1, 4, 0x293d91, 0x193581],
  ['footman', 'sentinel', 'Sentinel', 'Sentinels', 'Shield Hall', 'unlimitedRetaliation', 40, 1, 3, 5, 0x365aba, 0xe6ecff],
  ['griffin', 'sungriffin', 'Sun Griffin', 'Sun Griffins', 'Sunspire', 'jousting', 100, 3, 2, 8, 0xe8bb68, 0xfff4db],
  ['priest', 'bishop', 'Bishop', 'Bishops', 'Grand Cathedral', 'magicResist', 220, 2, 3, 17, 0xfff3cd, 0xe1ae34],
  ['cavalier', 'paladin', 'Paladin', 'Paladins', 'Paladin Court', 'steadfast', 500, 3, 4, 26, 0xf7f1df, 0x254ea3],
  ['angel', 'seraph', 'Seraph', 'Seraphim', 'Sanctum of Dawn', 'divineGrace', 1200, 4, 5, 50, 0xfff9ec, 0xffca55],

  ['imp', 'sparkimp', 'Cinder Imp', 'Cinder Imps', 'Ember Furnace', 'magicResist', 15, 2, 1, 2, 0x741635, 0xf34a1b],
  ['demon', 'brimstone', 'Brimstone Guard', 'Brimstone Guards', 'Brimstone Gate', 'fury', 20, 2, 2, 4, 0x412530, 0xdc4714],
  ['hellhound', 'ashhound', 'Ash Hound', 'Ash Hounds', 'Cinder Pens', 'rend', 45, 3, 1, 4, 0x241620, 0xff4811],
  ['succubus', 'matriarch', 'Flame Matriarch', 'Flame Matriarchs', 'Court of Embers', 'noMeleePenalty', 105, 3, 2, 8, 0x5a0c26, 0xff7544],
  ['charger', 'pyresteed', 'Pyre Steed', 'Pyre Steeds', 'Pyre Stables', 'jousting', 235, 3, 2, 15, 0x241021, 0xffb321],
  ['pitfiend', 'abysslord', 'Abyss Lord', 'Abyss Lords', 'Abyssal Forge', 'giantSlayer', 550, 4, 2, 28, 0x6d2670, 0xff6733],
  ['devil', 'overlord', 'Ashen Overlord', 'Ashen Overlords', 'Obsidian Throne', 'fury', 1134, 5, 3, 46, 0x241528, 0xff5914],

  ['sprite', 'bloom', 'Bloom Fairy', 'Bloom Fairies', 'Blossom Spring', 'magicResist', 16, 1, 2, 2, 0xe04988, 0xfcb2e7],
  ['longbow', 'sharpshooter', 'Sharpshooter', 'Sharpshooters', 'Hawkeye Lodge', 'trueAim', 30, 3, 1, 4, 0x193b2c, 0x477436],
  ['timberwolf', 'frostwolf', 'Silver Wolf', 'Silver Wolves', 'Moonlit Den', 'rend', 50, 2, 2, 5, 0xeaf1fa, 0x8cb2c6],
  ['druid', 'elder', 'Grove Elder', 'Grove Elders', 'Oracle Grove', 'piercing', 110, 2, 3, 8, 0x597d23, 0xeeca62],
  ['pegasus', 'windrunner', 'Windrunner', 'Windrunners', 'Cloud Palace', 'jousting', 240, 3, 2, 16, 0xfffcf1, 0x0eac81],
  ['treant', 'ancient', 'Forest Ancient', 'Forest Ancients', 'Heartwood', 'steadfast', 520, 2, 4, 40, 0x47321a, 0x80bd43],
  ['emerald', 'verdant', 'Verdant Wyrm', 'Verdant Wyrms', 'Crown of Leaves', 'magicResist', 1200, 4, 4, 48, 0x10442b, 0xffbe32],

  ['skeleton', 'boneguard', 'Bone Guard', 'Bone Guards', 'Ossuary', 'largeShield', 10, 1, 2, 2, 0x573466, 0xc6af90],
  ['zombie', 'revenant', 'Revenant', 'Revenants', 'Plague Vault', 'steadfast', 20, 1, 2, 6, 0x36233e, 0x9abb6a],
  ['ghost', 'wraith', 'Wraith', 'Wraiths', 'Veil Chapel', 'piercing', 45, 2, 2, 4, 0x143753, 0x3ae2dc],
  ['vampire', 'count', 'Blood Count', 'Blood Counts', 'Crimson Court', 'fury', 120, 3, 2, 10, 0x3c162d, 0x15101f],
  ['lich', 'archlich', 'Archlich', 'Archliches', 'Soul Reliquary', 'piercing', 245, 3, 2, 15, 0x301e55, 0xcc9a43],
  ['dreadknight', 'voidknight', 'Void Knight', 'Void Knights', 'Void Stables', 'magicResist', 540, 3, 3, 32, 0x171226, 0x5cebdc],
  ['bonewyrm', 'phantomwyrm', 'Phantom Dragon', 'Phantom Dragons', 'Wyrm Sepulchre', 'breath', 1150, 4, 4, 46, 0xd1e6e2, 0x32e8d4],

  ['gremlin', 'engineer', 'Engineer', 'Engineers', 'Tinker Hall', 'piercing', 16, 2, 1, 2, 0x633821, 0xe99628],
  ['gargoyle', 'obsidian', 'Obsidian Gargoyle', 'Obsidian Gargoyles', 'Obsidian Roost', 'largeShield', 25, 1, 3, 4, 0x464962, 0xa6b8d0],
  ['bronze', 'colossus', 'Brass Colossus', 'Brass Colossi', 'Royal Foundry', 'steadfast', 55, 2, 3, 6, 0xd19245, 0x51ffff],
  ['mage', 'archmage', 'Archmage', 'Archmages', 'Astral Library', 'trueAim', 125, 3, 2, 7, 0x142e7b, 0x305abc],
  ['djinn', 'sultan', 'Djinn Sultan', 'Djinn Sultans', 'Sultan’s Palace', 'giantSlayer', 240, 3, 2, 15, 0x24467c, 0xf8f2dc],
  ['moonfang', 'suntiger', 'Solar Tiger', 'Solar Tigers', 'Solar Garden', 'giantSlayer', 550, 3, 3, 28, 0xfff5de, 0x735633],
  ['titan', 'thunderlord', 'Thunder Lord', 'Thunder Lords', 'Thunder Spire', 'piercing', 1200, 5, 3, 50, 0x162f5f, 0xffc95e],
];

export const eliteIds = ranks.map((r) => r[1]);

function regalia(c: CreatureDef, body: number, accent: number): ModelSpec {
  const s = c.model;
  const wings = s.wings && {
    ...s.wings,
    span: s.wings.span * 1.09,
    color:
      c.faction === 'inferno'
        ? 0x881930
        : c.faction === 'necropolis'
          ? 0x389b9f
          : c.id === 'emerald'
            ? 0x299469
            : c.id === 'sprite'
              ? 0xffabee
              : 0xfff4d5,
  };
  if (s.kind === 'quad') {
    const armor = c.faction === 'necropolis' ? 0x412c69 : c.faction === 'sylvan' ? 0x127351 : 0xc58a31;
    return {
      ...s,
      body,
      accent,
      wings,
      armor,
      crest: accent,
      scale: s.scale * 1.04,
      rider: s.rider && { ...s.rider, body: armor, headColor: armor, ornate: true, crest: accent },
    };
  }
  return {
    ...s,
    body,
    headColor: accent,
    regalia: c.id,
    ornate: !['imp', 'treant', 'sprite', 'gremlin', 'ghost', 'bronze'].includes(c.id),
    wings,
    crest: c.faction === 'necropolis' ? 0x61ffdc : c.faction === 'inferno' ? 0xff6316 : c.faction === 'sylvan' ? 0x8af592 : 0xffc84a,
    scale: s.scale * 1.04,
    legs: body,
    weaponColor: s.weapon ? 0xffcc61 : undefined,
    ...(c.id === 'peasant' ? { weapon: 'spear', shield: 0x244989 } : {}),
    ...(c.id === 'skeleton' ? { shield: 0x4e2478 } : {}),
    ...(c.id === 'lich' ? { head: 'skull' } : {}),
    ...(c.id === 'angel' ? { headColor: 0xffeba2 } : {}),
    ...(c.id === 'treant' ? { glowEyes: 0x8fff15 } : {}),
    ...(c.id === 'bronze' ? { skin: 0xd8a45e, glowEyes: accent } : {}),
    ...(c.id === 'pitfiend' ? { skin: 0x743277 } : {}),
    ...(c.id === 'devil' ? { skin: 0x301624 } : {}),
  };
}

export function eliteCreatures(base: CreatureDef[]) {
  return ranks.map(([origin, id, name, plural, dwelling, ability, premium, atk, def, hp, body, accent]) => {
    const c = base.find((b) => b.id === origin)!;
    c.upgradeId = id;
    const upgraded: CreatureDef = {
      ...c,
      id,
      name,
      plural,
      baseId: origin,
      upgradeId: undefined,
      dwelling,
      attack: c.attack + atk,
      defense: c.defense + def,
      hp: c.hp + hp,
      minDmg: c.minDmg + Math.floor(c.tier / 3),
      maxDmg: c.maxDmg + Math.ceil(c.tier / 3),
      initiative: c.initiative + 1,
      shots: c.shots ? c.shots + 4 : 0,
      cost: { ...c.cost, gold: c.cost.gold! + premium },
      power: Math.ceil(c.power * (1 + premium / c.cost.gold!)),
      abilities: c.abilities.concat(ability),
      model: regalia(c, body, accent),
    };
    if (id === 'marksman') {
      upgraded.minDmg = 5;
      upgraded.maxDmg = 7;
      upgraded.abilities.push('piercingShot');
      upgraded.power = 350;
    }
    // Damage per arrow. The upgrade retains Double Shot and gains True Aim.
    if (id === 'sharpshooter') {
      upgraded.minDmg = 6;
      upgraded.maxDmg = 8;
      upgraded.power = 440;
    }
    return upgraded;
  });
}
