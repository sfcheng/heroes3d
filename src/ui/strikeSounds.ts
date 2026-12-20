import type { ModelSpec } from '../data/creatures';
import type { Sfx } from './audio';

export interface StrikeSound {
  motion: Sfx;
  impact: Sfx;
  pitch: number;
}

// Choose by the visible equipment, including mounted heroes. Shooters can
// still retaliate in melee, where their projectile sounds would be misleading.
export function strikeSound(model: ModelSpec, ranged = false): StrikeSound {
  if (model.kind === 'quad') {
    if (model.rider) return strikeSound(model.rider);
    switch (model.head) {
      case 'horse':
        return { motion: 'step', impact: 'hoof', pitch: 0.87 };
      case 'wolf':
        return { motion: 'snarl', impact: 'bite', pitch: model.glowEyes ? 0.78 : 1.04 };
      case 'tiger':
        return { motion: 'snarl', impact: 'claw', pitch: 0.72 };
      case 'eagle':
        return { motion: 'wingbeat', impact: 'claw', pitch: 0.92 };
      case 'dragon':
        return { motion: 'inferno', impact: 'boom', pitch: 0.78 };
    }
  }
  switch (model.weapon) {
    case 'pitchfork':
      return { motion: 'rush', impact: 'fork', pitch: 1.08 };
    case 'lance':
    case 'spear':
      return { motion: 'rush', impact: 'lance', pitch: 0.89 };
    case 'bow':
      return ranged ? { motion: 'shoot', impact: 'arrowHit', pitch: 1 } : { motion: 'rush', impact: 'staff', pitch: 1.19 };
    case 'staff':
      return ranged ? { motion: 'priest', impact: 'boom', pitch: 1.16 } : { motion: 'rush', impact: 'staff', pitch: 0.94 };
    case 'whip':
      return ranged ? { motion: 'succubus', impact: 'boom', pitch: 0.93 } : { motion: 'swing', impact: 'whip', pitch: 1.1 };
    case 'scythe':
      return { motion: 'sweep', impact: 'scythe', pitch: 0.85 };
    case 'sword':
      return model.scale > 1.2
        ? { motion: 'sweep', impact: 'bladeHeavy', pitch: model.halo ? 1.1 : 0.86 }
        : { motion: 'swing', impact: 'blade', pitch: 1 };
    default:
      if (model.head === 'bare' || model.head === 'boughs') return { motion: 'rush', impact: 'slam', pitch: 0.8 };
      if (model.wings) return { motion: 'wingbeat', impact: 'claw', pitch: 1.26 };
      return { motion: 'rush', impact: 'hide', pitch: 0.84 };
  }
}

// The quieter second layer comes from the defender. Keep metallic sounds
// exclusive to armor, and let Stoneskin override the usual surface.
export function contactSound(model: ModelSpec, stoneskin: boolean): Sfx {
  if (stoneskin) return 'rock';
  if (model.kind === 'quad') return model.armor !== undefined ? 'plate' : 'hide';
  if (model.head === 'bare') return 'rock';
  if (model.shield !== undefined || model.halo || ((model.bulk ?? 1) > 1.2 && !model.robe)) return 'plate';
  return model.head === 'horns' && !model.robe ? 'hide' : 'cloth';
}
