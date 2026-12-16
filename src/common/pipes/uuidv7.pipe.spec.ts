import { BadRequestException } from '@nestjs/common';
import { UuidV7Pipe } from './uuidv7.pipe';
import { generateUuidV7 } from '../utils/uuidv7.util';

describe('UuidV7Pipe', () => {
  let pipe: UuidV7Pipe;

  beforeEach(() => {
    pipe = new UuidV7Pipe();
  });

  it('should accept valid UUIDv7', () => {
    const validUuid = generateUuidV7();
    const result = pipe.transform(validUuid, { type: 'param', data: 'id' });
    expect(result).toBe(validUuid);
  });

  it('should reject invalid UUID string', () => {
    expect(() => {
      pipe.transform('invalid-uuid-12345', { type: 'param', data: 'id' });
    }).toThrow(BadRequestException);
  });

  it('should reject UUIDv4 because version byte is 4 not 7', () => {
    const uuidV4 = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
    expect(() => {
      pipe.transform(uuidV4, { type: 'param', data: 'resumeId' });
    }).toThrow(BadRequestException);
  });
});
