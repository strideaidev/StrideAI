/**
 * A short mark of a text (its length and a 32-bit FNV-1a hash), to tell later whether the text is still the same
 * without carrying the text along. Not a secret and not collision-proof; it only catches edits made in between.
 */
export function textMark(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${value.length}:${(hash >>> 0).toString(16)}`;
}
