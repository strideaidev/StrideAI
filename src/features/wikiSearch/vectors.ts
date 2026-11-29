// Compact vectors for the browser: unit length, eight bits per dimension, stored as text so they fit in IndexedDB as JSON.
// A 512-dimension vector takes 684 characters instead of 5,000 for the raw numbers, and a dot product is cosine similarity.

import { fromBase64, toBase64 } from "../../lib/base64";

/** Scales to unit length and quantizes each dimension to one signed byte. */
export function quantize(vector: number[]): string {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  const bytes = new Uint8Array(vector.length);
  for (let index = 0; index < vector.length; index++) {
    const scaled = Math.max(-127, Math.min(127, Math.round((vector[index] / norm) * 127)));
    bytes[index] = scaled & 0xff;
  }
  return toBase64(bytes);
}

/** The quantized vector as floats, close to unit length. */
export function dequantize(encoded: string): Float32Array {
  const bytes = fromBase64(encoded);
  const vector = new Float32Array(bytes.length);
  for (let index = 0; index < bytes.length; index++) vector[index] = ((bytes[index] << 24) >> 24) / 127;
  return vector;
}

/** Unit-length floats of a raw vector, for a query compared against stored vectors. */
export function normalize(vector: number[]): Float32Array {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  const unit = new Float32Array(vector.length);
  for (let index = 0; index < vector.length; index++) unit[index] = vector[index] / norm;
  return unit;
}

export function dot(a: Float32Array, b: Float32Array): number {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let index = 0; index < length; index++) sum += a[index] * b[index];
  return sum;
}

/** A short stable key for a passage's text, so vectors survive renames and re-chunking of unchanged text. */
export function textKey(text: string): string {
  let a = 5381;
  let b = 52711;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = ((a << 5) + a + code) | 0;
    b = ((b << 5) + b + code) | 0;
  }
  return `${text.length.toString(36)}.${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
