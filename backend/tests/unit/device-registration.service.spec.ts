/**
 * DeviceRegistrationService tests — agent pairing flow
 *
 * GIVEN an agent starts pairing, WHEN the owner confirms the code,
 * THEN the agent's next status poll returns a device token exactly once.
 */

import { DeviceRegistrationService } from '../../src/modules/devices/device-registration.service';
import { PairingStore } from '../../src/modules/devices/pairing.store';
import { verifyToken } from '../../src/modules/auth/tokens';
import {
  DeviceAlreadyRegisteredError,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
} from '../../src/modules/devices/device.types';

describe('DeviceRegistrationService (pairing)', () => {
  let db: { query: jest.Mock; queryOne: jest.Mock };
  let store: PairingStore;
  let service: DeviceRegistrationService;

  const agentRequest = {
    deviceName: 'Office PC',
    deviceType: 'WINDOWS' as const,
    deviceUuid: 'hw-uuid-1',
  };

  beforeEach(() => {
    db = { query: jest.fn(), queryOne: jest.fn() };
    store = new PairingStore();
    service = new DeviceRegistrationService(db as any, store);
  });

  afterEach(() => store.onModuleDestroy());

  describe('initializeRegistration()', () => {
    it('returns a 6-char code without vowels and a registration token', async () => {
      db.queryOne.mockResolvedValueOnce(null); // uuid not registered

      const result = await service.initializeRegistration(agentRequest);

      expect(result.registrationCode).toMatch(/^[BCDFGHJKMNPQRSTVWXYZ23456789]{6}$/);
      expect(verifyToken(result.registrationToken, 'registration').sub).toBeDefined();
      expect(result.expiresIn).toBeGreaterThan(0);
    });

    it('rejects an invalid device type', async () => {
      await expect(
        service.initializeRegistration({ ...agentRequest, deviceType: 'ANDROID' as any })
      ).rejects.toThrow('Invalid device type');
    });

    it('rejects a device UUID that is already registered', async () => {
      db.queryOne.mockResolvedValueOnce({ id: 'existing' });
      await expect(service.initializeRegistration(agentRequest)).rejects.toThrow(
        DeviceAlreadyRegisteredError
      );
    });
  });

  describe('confirmRegistration() + getRegistrationStatus()', () => {
    it('reports pending until the owner confirms, then issues a device token once', async () => {
      db.queryOne.mockResolvedValueOnce(null);
      const init = await service.initializeRegistration(agentRequest);

      await expect(service.getRegistrationStatus(init.registrationToken)).resolves.toEqual({
        status: 'pending',
      });

      db.queryOne.mockResolvedValueOnce({ id: 'device-1', device_name: 'Office PC' });
      const confirmed = await service.confirmRegistration('user-1', {
        registrationCode: init.registrationCode.toLowerCase(), // case-insensitive
      });
      expect(confirmed).toMatchObject({ deviceId: 'device-1', registrationSuccess: true });

      const insert = db.queryOne.mock.calls[1];
      expect(insert[0]).toContain('INSERT INTO devices');
      expect(insert[1]).toEqual(expect.arrayContaining(['user-1', 'Office PC', 'WINDOWS', 'hw-uuid-1']));

      const status = await service.getRegistrationStatus(init.registrationToken);
      expect(status.status).toBe('confirmed');
      if (status.status !== 'confirmed') throw new Error('unreachable');
      expect(status.deviceId).toBe('device-1');
      expect(verifyToken(status.deviceToken, 'device').sub).toBe('device-1');

      // The token is handed out only once
      await expect(service.getRegistrationStatus(init.registrationToken)).rejects.toThrow(
        RegistrationExpiredError
      );
    });

    it('hashes the optional device password', async () => {
      db.queryOne.mockResolvedValueOnce(null);
      const init = await service.initializeRegistration(agentRequest);

      db.queryOne.mockResolvedValueOnce({ id: 'device-1', device_name: 'Office PC' });
      await service.confirmRegistration('user-1', {
        registrationCode: init.registrationCode,
        devicePassword: 'S3cret!pass',
      });

      const params = db.queryOne.mock.calls[1][1];
      expect(params).toContain(true); // is_password_protected
      expect(params).not.toContain('S3cret!pass');
      expect(params.find((p: unknown) => typeof p === 'string' && p.startsWith('$2'))).toBeDefined();
    });

    it('rejects an unknown code', async () => {
      await expect(
        service.confirmRegistration('user-1', { registrationCode: 'ZZZZZZ' })
      ).rejects.toThrow(InvalidRegistrationCodeError);
    });

    it('rejects a code that has expired', async () => {
      jest.useFakeTimers();
      try {
        db.queryOne.mockResolvedValueOnce(null);
        const init = await service.initializeRegistration(agentRequest);
        jest.advanceTimersByTime(60 * 60 * 1000 + 1);

        await expect(
          service.confirmRegistration('user-1', { registrationCode: init.registrationCode })
        ).rejects.toThrow(InvalidRegistrationCodeError);
      } finally {
        jest.useRealTimers();
      }
    });

    it('rejects a status poll with a non-registration token', async () => {
      await expect(service.getRegistrationStatus('not-a-token')).rejects.toThrow(
        InvalidRegistrationCodeError
      );
    });
  });
});
