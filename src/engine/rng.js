/**
 * Cryptographically fair RNG utilities using Web Crypto API (crypto.getRandomValues).
 * Uses rejection sampling to guarantee 100% uniform distribution with zero modulo bias.
 */

function getCrypto() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API (crypto.getRandomValues) is required for fair RNG.');
}

/**
 * Returns a uniformly distributed integer in [min, max] inclusive.
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function secureRandomInt(min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`Invalid range [${min}, ${max}]`);
  }
  const range = max - min + 1;
  if (range === 1) return min;

  const cryptoObj = getCrypto();
  const maxUint32 = 0x100000000;
  const limit = Math.floor(maxUint32 / range) * range;
  const buf = new Uint32Array(1);

  let value;
  do {
    cryptoObj.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);

  return min + (value % range);
}

/**
 * Rolls a 100% fair 6-sided die (1..6).
 * @returns {number}
 */
export function rollFairDie() {
  return secureRandomInt(1, 6);
}

/**
 * Returns a cryptographically unbiased Fisher-Yates shuffled copy of an array.
 * @template T
 * @param {readonly T[]} items
 * @returns {T[]}
 */
export function secureShuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(0, i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates an unguessable room code (e.g. 6 chars, avoiding ambiguous O/0/I/1).
 * @param {number} length
 * @returns {string}
 */
export function generateRoomCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[secureRandomInt(0, CODE_ALPHABET.length - 1)];
  }
  return out;
}

/**
 * Generates a unique client/player ID.
 * @returns {string}
 */
export function generateId(prefix = 'p') {
  const cryptoObj = getCrypto();
  const bytes = new Uint8Array(8);
  cryptoObj.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}
