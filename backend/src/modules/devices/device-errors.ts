/**
 * Maps device and relay domain errors to HTTP exceptions.
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  BadGatewayException,
} from '@nestjs/common';
import { RelayRequestError } from '../relay/agent-connection';
import {
  StorageConflictError,
  StorageError,
  StorageLockedError,
  StorageNotFoundError,
  StoragePasswordError,
  StorageSyncingError,
  StorageThrottledError,
} from './storage.types';
import {
  DeviceAlreadyRegisteredError,
  DeviceError,
  DeviceNotFoundError,
  DevicePasswordError,
  ForbiddenError,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
} from './device.types';

export function toHttpException(error: unknown): unknown {
  if (error instanceof HttpException) return error;

  if (error instanceof DeviceError) {
    const body = { error: error.message, code: error.code };
    if (error instanceof DeviceNotFoundError) return new NotFoundException(body);
    if (error instanceof ForbiddenError) return new ForbiddenException(body);
    if (error instanceof DevicePasswordError) return new ForbiddenException(body);
    if (error instanceof DeviceAlreadyRegisteredError) return new ConflictException(body);
    if (error instanceof InvalidRegistrationCodeError) return new BadRequestException(body);
    if (error instanceof RegistrationExpiredError) return new HttpException(body, HttpStatus.GONE);
    return new BadRequestException(body);
  }

  if (error instanceof StorageError) {
    const body: Record<string, unknown> = { error: error.message, code: error.code };
    if (error instanceof StorageLockedError) return new ForbiddenException({ ...body, storageId: error.storageId, storageName: error.storageName });
    if (error instanceof StoragePasswordError) return new ForbiddenException(body);
    if (error instanceof StorageThrottledError) return new HttpException({ ...body, retryAfter: error.retryAfter }, HttpStatus.TOO_MANY_REQUESTS);
    if (error instanceof StorageNotFoundError) return new NotFoundException(body);
    if (error instanceof StorageConflictError || error instanceof StorageSyncingError) return new ConflictException(body);
    return new BadRequestException(body);
  }

  if (error instanceof RelayRequestError) {
    const body = { error: error.message, code: error.code };
    switch (error.code) {
      case 'DEVICE_OFFLINE':
        return new ServiceUnavailableException(body);
      case 'AGENT_OUTDATED':
        return new ConflictException(body);
      case 'TIMEOUT':
        return new GatewayTimeoutException(body);
      case 'NOT_FOUND':
      case 'UNKNOWN_ROOT':
        return new NotFoundException(body);
      case 'FORBIDDEN_PATH':
        return new ForbiddenException(body);
      case 'NOT_A_DIRECTORY':
      case 'NOT_A_FILE':
      case 'BAD_REQUEST':
        return new BadRequestException(body);
      case 'ALREADY_EXISTS':
        return new ConflictException(body);
      case 'INVALID_NAME':
        return new BadRequestException(body);
      case 'READ_ONLY':
        return new ForbiddenException(body);
      case 'RANGE_NOT_SATISFIABLE':
        return new HttpException(body, HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      default:
        return new BadGatewayException({ error: 'Device error', code: error.code });
    }
  }

  return error;
}
