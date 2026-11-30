export function cryptoRandom(): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

export function randInt(
  min: number,
  max: number,
  rng: () => number = cryptoRandom
): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function randFloat(
  min: number,
  max: number,
  rng: () => number = cryptoRandom
): number {
  return min + rng() * (max - min);
}

export function pickRandom<T>(
  items: readonly T[],
  rng: () => number = cryptoRandom
): T {
  return items[Math.floor(rng() * items.length)] ?? items[0];
}

export function shuffleWithRng<T>(
  items: readonly T[],
  rng: () => number = cryptoRandom
): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
