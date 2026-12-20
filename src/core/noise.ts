export const hash = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Smooth, stable noise in world space, independent of mesh resolution. */
export function field(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z);
  const u = x - i,
    v = z - j;
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return (
    (1 - b) * ((1 - a) * hash(i, j) + a * hash(i + 1, j)) + b * ((1 - a) * hash(i, j + 1) + a * hash(i + 1, j + 1))
  );
}
