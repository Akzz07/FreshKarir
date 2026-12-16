import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isValidUuidV7 } from '../utils/uuidv7.util';

@Injectable()
export class UuidV7Pipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    const paramName = metadata.data ? `'${metadata.data}'` : 'ID parameter';

    if (typeof value !== 'string' || !isValidUuidV7(value)) {
      // Truncate reflected user input to prevent log forging or oversized error responses
      const safeEcho = String(value ?? '').slice(0, 36);
      throw new BadRequestException(
        `Validation failed: ${paramName} must be a valid UUIDv7 (received: '${safeEcho}')`,
      );
    }

    return value;
  }
}
