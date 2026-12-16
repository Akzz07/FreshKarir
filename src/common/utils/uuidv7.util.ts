import { randomBytes } from 'crypto';

/**
 * Generates an RFC 9562 compliant UUIDv7 using Node.js crypto module.
 * 48 bits: Unix timestamp in milliseconds
 * 4 bits: Version 7 (0b0111)
 * 12 bits: Random data
 * 2 bits: Variant 10 (0b10)
 * 62 bits: Random data
 */
export function generateUuidV7(): string {
  const bytes = randomBytes(16);
  const now = Date.now();

  // Timestamp: 48 bits (6 bytes)
  bytes[0] = Math.floor(now / 0x10000000000) & 0xff;
  bytes[1] = Math.floor(now / 0x100000000) & 0xff;
  bytes[2] = Math.floor(now / 0x1000000) & 0xff;
  bytes[3] = Math.floor(now / 0x10000) & 0xff;
  bytes[4] = Math.floor(now / 0x100) & 0xff;
  bytes[5] = now & 0xff;

  // Version 7: 4 bits in high nibble of byte 6 (0x70)
  const byte6 = bytes[6] ?? 0;
  bytes[6] = (byte6 & 0x0f) | 0x70;

  // Variant 10: 2 bits in high bits of byte 8 (0x80)
  const byte8 = bytes[8] ?? 0;
  bytes[8] = (byte8 & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export const UUIDV7_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuidV7(value: string): boolean {
  return UUIDV7_REGEX.test(value);
}
