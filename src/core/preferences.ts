/** Device preferences stay separate from campaign data and survive loading a save. */
function choice<T extends string>(key: string, options: readonly T[], fallback: T) {
  const name = 'hero3d-' + key;
  let value: T = fallback;
  try {
    const saved = localStorage.getItem(name);
    value = options.find((o) => o === saved) ?? fallback;
  } catch {
    /* Session-only settings. */
  }
  return {
    options,
    get: () => value,
    set(next: T) {
      value = next;
      try {
        localStorage.setItem(name, next);
      } catch {
        /* Session-only settings. */
      }
    },
  };
}

export const graphics = choice('graphics', ['Performance', 'Balanced', 'Quality'] as const, 'Quality');
export const battleSpeed = choice('battle-speed', ['1', '2', '4'] as const, '1');
export const attackCloseUps = choice('attack-close-ups', ['Off', 'On'] as const, 'Off');
export const rivalMovement = choice('rival-movement', ['Normal', 'Fast', 'Instant'] as const, 'Normal');
export const tips = choice('tips', ['Off', 'On'] as const, 'On');
export const dominionPanel = choice('dominion-panel', ['Expanded', 'Collapsed'] as const, 'Expanded');
