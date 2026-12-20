import { parseLevel } from '../engine/parser.ts';
import { LevelDef } from '../engine/types.ts';

/**
 * Encodes a LevelDef into a compact URL-safe base64 hash string (#level=...).
 */
export function encodeLevelToHash(level: LevelDef): string {
  const json = JSON.stringify(level);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#level=${b64}`;
}

/**
 * Decodes and validates a LevelDef from a URL hash string. Returns null if invalid.
 */
export function decodeLevelFromHash(hash: string): LevelDef | null {
  const match = hash.match(/^#level=([A-Za-z0-9_-]+)$/);
  if (!match) return null;
  try {
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as LevelDef;
    // Validate via engine parser
    parseLevel(parsed);
    return parsed;
  } catch {
    return null;
  }
}
