/**
 * PairingStore
 * In-memory store of pending device pairings, keyed by pairing code.
 *
 * Pairings live for at most an hour, so losing them on restart only means
 * the agent restarts pairing. Running several backend instances would need
 * this moved to Redis (the relay registry has the same constraint).
 */

import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DeviceType } from './device.types';

export interface PendingPairing {
  pairingId: string;
  code: string;
  deviceName: string;
  deviceType: DeviceType;
  deviceUuid: string;
  expiresAt: number;
  confirmedDeviceId?: string;
}

const SWEEP_INTERVAL_MS = 60 * 1000;

@Injectable()
export class PairingStore implements OnModuleDestroy {
  private byCode = new Map<string, PendingPairing>();
  private codeById = new Map<string, string>();
  private sweeper: NodeJS.Timeout;

  constructor() {
    this.sweeper = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
    this.sweeper.unref();
  }

  hasCode(code: string): boolean {
    return this.getByCode(code) !== undefined;
  }

  add(pairing: PendingPairing): void {
    this.byCode.set(pairing.code, pairing);
    this.codeById.set(pairing.pairingId, pairing.code);
  }

  getByCode(code: string): PendingPairing | undefined {
    const pairing = this.byCode.get(code);
    if (pairing && pairing.expiresAt <= Date.now()) {
      this.remove(pairing);
      return undefined;
    }
    return pairing;
  }

  getById(pairingId: string): PendingPairing | undefined {
    const code = this.codeById.get(pairingId);
    return code ? this.getByCode(code) : undefined;
  }

  remove(pairing: PendingPairing): void {
    this.byCode.delete(pairing.code);
    this.codeById.delete(pairing.pairingId);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private sweep(): void {
    const now = Date.now();
    for (const pairing of this.byCode.values()) {
      if (pairing.expiresAt <= now) this.remove(pairing);
    }
  }
}
