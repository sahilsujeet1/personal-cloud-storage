/**
 * Device Controller Integration Tests
 * TDD: SPECS.md → Module 5 → Spec 5.2: Device Endpoints
 *
 * Services are mocked; the real JwtAuthGuard and error mapping are exercised.
 */

import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DeviceController } from '../../src/modules/devices/device.controller';
import { DeviceRegistrationService } from '../../src/modules/devices/device-registration.service';
import { DeviceService } from '../../src/modules/devices/device.service';
import { RateLimitInterceptor } from '../../src/common/interceptors/rate-limit.interceptor';
import { signToken } from '../../src/modules/auth/tokens';
import {
  DeviceAlreadyRegisteredError,
  DeviceNotFoundError,
  DevicePasswordError,
  DeviceValidationError,
  ForbiddenError,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
} from '../../src/modules/devices/device.types';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DEVICE_ID = '33333333-3333-4333-8333-333333333333';

describe('DeviceController (Integration Tests)', () => {
  let app: INestApplication;
  const registration = {
    initializeRegistration: jest.fn(),
    confirmRegistration: jest.fn(),
    getRegistrationStatus: jest.fn(),
  };
  const devices = {
    getDevices: jest.fn(),
    getDevice: jest.fn(),
    updateDevice: jest.fn(),
    deleteDevice: jest.fn(),
    unlock: jest.fn(),
  };
  const auth = { Authorization: `Bearer ${signToken({ sub: USER_ID, type: 'access' }, 600)}` };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DeviceController],
      providers: [
        { provide: DeviceRegistrationService, useValue: registration },
        { provide: DeviceService, useValue: devices },
      ],
    })
      .overrideInterceptor(RateLimitInterceptor)
      .useValue({ intercept: (_ctx: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('POST /api/v1/devices/register-init (agent)', () => {
    const body = { deviceName: 'Office PC', deviceType: 'WINDOWS', deviceUuid: 'hw-1' };

    it('starts pairing without user auth (SPEC 5.2)', async () => {
      registration.initializeRegistration.mockResolvedValueOnce({
        registrationCode: 'X7K9M2',
        registrationToken: 'reg-token',
        expiresIn: 3600,
      });

      const res = await http().post('/api/v1/devices/register-init').send(body);

      expect(res.status).toBe(200);
      expect(res.body.registrationCode).toBe('X7K9M2');
      expect(registration.initializeRegistration).toHaveBeenCalledWith(body);
    });

    it('returns 400 for an invalid device type', async () => {
      registration.initializeRegistration.mockRejectedValueOnce(new DeviceValidationError('Invalid device type'));
      const res = await http().post('/api/v1/devices/register-init').send({ ...body, deviceType: 'X' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('returns 409 for an already registered device', async () => {
      registration.initializeRegistration.mockRejectedValueOnce(new DeviceAlreadyRegisteredError());
      const res = await http().post('/api/v1/devices/register-init').send(body);
      expect(res.status).toBe(409);
    });
  });

  describe('POST /api/v1/devices/register-status (agent)', () => {
    it('returns pending, then the device token', async () => {
      registration.getRegistrationStatus
        .mockResolvedValueOnce({ status: 'pending' })
        .mockResolvedValueOnce({ status: 'confirmed', deviceId: DEVICE_ID, deviceToken: 'dev-token' });

      const pending = await http().post('/api/v1/devices/register-status').send({ registrationToken: 't' });
      const confirmed = await http().post('/api/v1/devices/register-status').send({ registrationToken: 't' });

      expect(pending.body).toEqual({ status: 'pending' });
      expect(confirmed.body).toEqual({ status: 'confirmed', deviceId: DEVICE_ID, deviceToken: 'dev-token' });
    });

    it('returns 410 when the pairing expired', async () => {
      registration.getRegistrationStatus.mockRejectedValueOnce(new RegistrationExpiredError());
      const res = await http().post('/api/v1/devices/register-status').send({ registrationToken: 't' });
      expect(res.status).toBe(410);
    });
  });

  describe('POST /api/v1/devices/register-confirm (owner)', () => {
    it('requires a user token', async () => {
      const res = await http().post('/api/v1/devices/register-confirm').send({ registrationCode: 'X7K9M2' });
      expect(res.status).toBe(401);
      expect(registration.confirmRegistration).not.toHaveBeenCalled();
    });

    it('claims the device for the authenticated user', async () => {
      registration.confirmRegistration.mockResolvedValueOnce({
        deviceId: DEVICE_ID,
        deviceName: 'Office PC',
        registrationSuccess: true,
      });

      const res = await http()
        .post('/api/v1/devices/register-confirm')
        .set(auth)
        .send({ registrationCode: 'X7K9M2' });

      expect(res.status).toBe(200);
      expect(registration.confirmRegistration).toHaveBeenCalledWith(USER_ID, { registrationCode: 'X7K9M2' });
    });

    it('returns 400 for an invalid code', async () => {
      registration.confirmRegistration.mockRejectedValueOnce(new InvalidRegistrationCodeError());
      const res = await http()
        .post('/api/v1/devices/register-confirm')
        .set(auth)
        .send({ registrationCode: 'ZZZZZZ' });
      expect(res.status).toBe(400);
    });
  });

  describe('device management', () => {
    it("lists only the caller's devices", async () => {
      devices.getDevices.mockResolvedValueOnce([{ id: DEVICE_ID, name: 'Office PC', isActive: true }]);

      const res = await http().get('/api/v1/devices').set(auth);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(devices.getDevices).toHaveBeenCalledWith(USER_ID);
    });

    it('rejects requests without a token', async () => {
      expect((await http().get('/api/v1/devices')).status).toBe(401);
    });

    it('returns 400 for a malformed device id', async () => {
      const res = await http().get('/api/v1/devices/not-a-uuid').set(auth);
      expect(res.status).toBe(400);
    });

    it('maps not found / not owner to 404 / 403', async () => {
      devices.getDevice.mockRejectedValueOnce(new DeviceNotFoundError());
      expect((await http().get(`/api/v1/devices/${DEVICE_ID}`).set(auth)).status).toBe(404);

      devices.getDevice.mockRejectedValueOnce(new ForbiddenError());
      expect((await http().get(`/api/v1/devices/${DEVICE_ID}`).set(auth)).status).toBe(403);
    });

    it('renames a device', async () => {
      devices.updateDevice.mockResolvedValueOnce({ id: DEVICE_ID, name: 'Studio PC' });
      const res = await http().put(`/api/v1/devices/${DEVICE_ID}`).set(auth).send({ name: 'Studio PC' });
      expect(res.status).toBe(200);
      expect(devices.updateDevice).toHaveBeenCalledWith(USER_ID, DEVICE_ID, { name: 'Studio PC' });
    });

    it('deletes a device', async () => {
      devices.deleteDevice.mockResolvedValueOnce({ success: true, message: 'Device deleted successfully' });
      const res = await http().delete(`/api/v1/devices/${DEVICE_ID}`).set(auth);
      expect(res.status).toBe(200);
      expect(devices.deleteDevice).toHaveBeenCalledWith(USER_ID, DEVICE_ID);
    });

    it('unlocks a password-protected device, 403 on wrong password', async () => {
      devices.unlock.mockResolvedValueOnce({ unlockToken: 'u', expiresIn: 3600 });
      const ok = await http().post(`/api/v1/devices/${DEVICE_ID}/unlock`).set(auth).send({ password: 'p' });
      expect(ok.status).toBe(200);

      devices.unlock.mockRejectedValueOnce(new DevicePasswordError());
      const bad = await http().post(`/api/v1/devices/${DEVICE_ID}/unlock`).set(auth).send({ password: 'x' });
      expect(bad.status).toBe(403);
    });
  });
});
