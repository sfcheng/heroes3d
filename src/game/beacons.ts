import type { GameState, MapObj } from './types';

export const HOLD_DAYS = 5;
export const TRIBUTE = 350;
export const BEACON_NAMES = ['Northstar', 'Meridian', 'Sunfall', 'Westwatch', 'Dawnspire'];
export const beaconName = (o: MapObj) => BEACON_NAMES[o.beacon!];

export function dominion(s: GameState) {
  const sites = s.objects.filter(o => o.type === 'beacon');
  const need = Math.floor(sites.length / 2) + 1;
  const leader = s.players.find(p => p.alive && sites.filter(o => o.owner === p.id).length >= need);
  return { sites, need, leader };
}

// Taking a second site back on the same turn must not restore a broken streak.
export function updateDominion(s: GameState, dawn = false) {
  const { leader } = dominion(s);
  if (!leader) {
    delete s.dominion;
    return;
  }
  if (s.dominion?.owner !== leader.id) s.dominion = { owner: leader.id, days: 0 };
  if (dawn && ++s.dominion.days >= HOLD_DAYS) s.winner = leader.id;
}
