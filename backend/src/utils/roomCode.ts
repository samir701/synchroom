import crypto from 'crypto';

// Excludes ambiguous characters: 0, O, 1, I, L
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const DEFAULT_ROOM_CODE_LENGTH = 8;

/**
 * Generates a cryptographically secure, human-readable room invitation code.
 * Never trusts codes supplied by the frontend.
 */
export function generateRoomCode(length = DEFAULT_ROOM_CODE_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    const byte = bytes[i] ?? 0;
    code += ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}
