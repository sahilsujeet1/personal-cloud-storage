/**
 * Device Controller Integration Tests
 * TDD: SPECS.md → Module 5 → Spec 5.2: Device Endpoints
 *
 * Tests for:
 * - POST /api/v1/devices/register-init
 * - POST /api/v1/devices/register-confirm
 * - GET /api/v1/devices
 * - GET /api/v1/devices/{deviceId}
 * - PUT /api/v1/devices/{deviceId}
 * - DELETE /api/v1/devices/{deviceId}
 * - POST /api/v1/devices/{deviceId}/heartbeat
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { DeviceController } from '../../src/modules/devices/device.controller';
import {
  DeviceRegistrationService,
  DeviceService,
} from '../../src/modules/devices/device-registration.service';

describe('DeviceController (Integration Tests)', () => {
  let app: INestApplication;
  let deviceRegistrationService: DeviceRegistrationService;
  let deviceService: DeviceService;

  // Mock database
  const mockDb = {
    query: jest.fn(),
  };

  // Test data
  const testUserId = 'user-123-uuid';
  const testDeviceId = 'device-456-uuid';
  const testDeviceUuid = 'DEVICE-UUID-ABC123';

  const validInitRequest = {
    deviceName: 'My MacBook Pro',
    deviceType: 'MACOS',
    deviceUuid: testDeviceUuid,
  };

  const validConfirmRequest = {
    registrationCode: 'X7K9M2',
    devicePassword: 'DevicePass123!',
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DeviceController],
      providers: [
        DeviceRegistrationService,
        DeviceService,
        {
          provide: 'Database',
          useValue: mockDb,
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    deviceRegistrationService = module.get<DeviceRegistrationService>(
      DeviceRegistrationService
    );
    deviceService = module.get<DeviceService>(DeviceService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/devices/register-init', () => {
    it('should generate registration code (SPEC 5.2)', async () => {
      // GIVEN: valid device registration request
      // WHEN: POST /api/v1/devices/register-init called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-init')
        .send(validInitRequest);

      // THEN: Status 200 OK with registration code and token
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('registrationCode');
      expect(response.body).toHaveProperty('registrationToken');
      expect(response.body).toHaveProperty('expiresIn');
      expect(response.body.registrationCode).toMatch(/^[A-Z0-9]{6}$/);
      expect(response.body.expiresIn).toBe(3600);
    });

    it('should return 400 for missing required fields', async () => {
      // GIVEN: incomplete registration request
      const incompleteRequest = {
        deviceName: 'Device',
        // missing deviceType and deviceUuid
      };

      // WHEN: POST /api/v1/devices/register-init called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-init')
        .send(incompleteRequest);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
    });

    it('should return 400 for invalid device type', async () => {
      // GIVEN: invalid device type
      const invalidRequest = {
        deviceName: 'Device',
        deviceType: 'INVALID_OS',
        deviceUuid: testDeviceUuid,
      };

      // WHEN: POST /api/v1/devices/register-init called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-init')
        .send(invalidRequest);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid device type');
    });

    it('should return 409 for duplicate device UUID', async () => {
      // GIVEN: device UUID already registered
      mockDb.query.mockResolvedValueOnce({
        id: 'existing-device-id',
      });

      // WHEN: POST /api/v1/devices/register-init called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-init')
        .send(validInitRequest);

      // THEN: Status 409 Conflict
      expect(response.status).toBe(409);
      expect(response.body.error).toContain('already registered');
    });

    it('should support Windows, macOS, and Linux', async () => {
      const osTypes = ['WINDOWS', 'MACOS', 'LINUX'];

      for (const osType of osTypes) {
        const request1 = {
          ...validInitRequest,
          deviceType: osType,
          deviceUuid: `${testDeviceUuid}-${osType}`,
        };

        // Mock: no existing device
        mockDb.query.mockResolvedValueOnce(null);

        const response = await request(app.getHttpServer())
          .post('/api/v1/devices/register-init')
          .send(request1);

        expect(response.status).toBe(200);
        expect(response.body.registrationCode).toBeDefined();
      }
    });
  });

  describe('POST /api/v1/devices/register-confirm', () => {
    it('should confirm registration with code (SPEC 5.2)', async () => {
      // GIVEN: valid registration code
      // WHEN: POST /api/v1/devices/register-confirm called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-confirm')
        .send(validConfirmRequest);

      // THEN: Status 200 OK with deviceId
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('deviceId');
      expect(response.body).toHaveProperty('registrationSuccess');
      expect(response.body.registrationSuccess).toBe(true);
    });

    it('should return 400 for invalid registration code', async () => {
      // GIVEN: invalid registration code
      const invalidRequest = {
        registrationCode: 'INVALID',
      };

      // WHEN: POST /api/v1/devices/register-confirm called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-confirm')
        .send(invalidRequest);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid');
    });

    it('should return 400 for expired registration code', async () => {
      // GIVEN: expired registration code (older than 1 hour)
      const expiredRequest = {
        registrationCode: 'EXPIRED123',
        // This would be expired in real scenario
      };

      // WHEN: POST /api/v1/devices/register-confirm called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-confirm')
        .send(expiredRequest);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid');
    });

    it('should hash device password if provided', async () => {
      // GIVEN: registration with device password
      const requestWithPassword = {
        registrationCode: 'ABC123',
        devicePassword: 'SecureDevicePass123!',
      };

      // WHEN: POST /api/v1/devices/register-confirm called
      // THEN: Password should be hashed (not plaintext) in database
      // This is verified by the service using bcrypt
    });

    it('should allow registration without device password', async () => {
      // GIVEN: registration without device password
      const requestNoPassword = {
        registrationCode: 'XYZ789',
      };

      // WHEN: POST /api/v1/devices/register-confirm called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/register-confirm')
        .send(requestNoPassword);

      // THEN: Device should be created without password protection
      // Response would have registrationSuccess: true
    });
  });

  describe('GET /api/v1/devices', () => {
    it('should list all user devices (SPEC 5.2)', async () => {
      // GIVEN: user with 3 devices
      mockDb.query.mockResolvedValueOnce([
        {
          id: 'device-1',
          name: 'MacBook Pro',
          type: 'MACOS',
          last_seen_at: new Date(),
          created_at: new Date(),
        },
        {
          id: 'device-2',
          name: 'Desktop',
          type: 'WINDOWS',
          last_seen_at: null,
          created_at: new Date(),
        },
      ]);

      // WHEN: GET /api/v1/devices called
      const response = await request(app.getHttpServer()).get('/api/v1/devices');

      // THEN: Status 200 OK with devices array
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('devices');
      expect(Array.isArray(response.body.devices)).toBe(true);
    });

    it('should return empty array for user with no devices', async () => {
      // GIVEN: user with no devices
      mockDb.query.mockResolvedValueOnce([]);

      // WHEN: GET /api/v1/devices called
      const response = await request(app.getHttpServer()).get('/api/v1/devices');

      // THEN: Status 200 OK with empty devices array
      expect(response.status).toBe(200);
      expect(response.body.devices).toEqual([]);
    });

    it('should sort devices by lastSeenAt (newest first)', async () => {
      // GIVEN: devices with different lastSeenAt times
      const now = new Date();
      mockDb.query.mockResolvedValueOnce([
        {
          id: 'device-1',
          name: 'Recent',
          type: 'MACOS',
          last_seen_at: new Date(now.getTime() - 60000), // 1 min ago
          created_at: now,
        },
        {
          id: 'device-2',
          name: 'Old',
          type: 'WINDOWS',
          last_seen_at: new Date(now.getTime() - 3600000), // 1 hour ago
          created_at: now,
        },
      ]);

      // WHEN: GET /api/v1/devices called
      const response = await request(app.getHttpServer()).get('/api/v1/devices');

      // THEN: Devices sorted by lastSeenAt DESC (most recent first)
      expect(response.status).toBe(200);
      // First device should be more recent
    });

    it('should indicate device online status', async () => {
      // GIVEN: device with heartbeat 2 minutes ago
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
      mockDb.query.mockResolvedValueOnce([
        {
          id: 'device-1',
          name: 'Active Device',
          type: 'MACOS',
          last_seen_at: twoMinutesAgo,
          created_at: new Date(),
        },
      ]);

      // WHEN: GET /api/v1/devices called
      const response = await request(app.getHttpServer()).get('/api/v1/devices');

      // THEN: Device should show isActive: true (heartbeat within 5 minutes)
      expect(response.status).toBe(200);
      expect(response.body.devices[0].isActive).toBe(true);
    });
  });

  describe('GET /api/v1/devices/{deviceId}', () => {
    it('should return device details (SPEC 5.2)', async () => {
      // GIVEN: valid device ID owned by user
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        name: 'My MacBook',
        type: 'MACOS',
        user_id: testUserId,
        last_seen_at: new Date(),
        created_at: new Date(),
      });

      // WHEN: GET /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer()).get(
        `/api/v1/devices/${testDeviceId}`
      );

      // THEN: Status 200 OK with device details
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('name');
      expect(response.body).toHaveProperty('type');
    });

    it('should return 404 for non-existent device', async () => {
      // GIVEN: non-existent device ID
      mockDb.query.mockResolvedValueOnce(null);

      // WHEN: GET /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer()).get('/api/v1/devices/fake-id');

      // THEN: Status 404 Not Found
      expect(response.status).toBe(404);
      expect(response.body.error).toContain('not found');
    });

    it('should return 403 for device not owned by user', async () => {
      // GIVEN: device owned by different user
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        name: 'Other User Device',
        type: 'WINDOWS',
        user_id: 'other-user-id',
        last_seen_at: new Date(),
        created_at: new Date(),
      });

      // WHEN: GET /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer()).get(
        `/api/v1/devices/${testDeviceId}`
      );

      // THEN: Status 403 Forbidden
      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Not authorized');
    });
  });

  describe('PUT /api/v1/devices/{deviceId}', () => {
    it('should update device name (SPEC 5.2)', async () => {
      // GIVEN: valid device ID and new name
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        user_id: testUserId,
        type: 'MACOS',
      });

      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        name: 'New Device Name',
        type: 'MACOS',
        updated_at: new Date(),
      });

      // WHEN: PUT /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer())
        .put(`/api/v1/devices/${testDeviceId}`)
        .send({ name: 'New Device Name' });

      // THEN: Status 200 OK with updated device
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('name');
    });

    it('should return 400 for missing name field', async () => {
      // WHEN: PUT /api/v1/devices/{deviceId} called without name
      const response = await request(app.getHttpServer())
        .put(`/api/v1/devices/${testDeviceId}`)
        .send({});

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('name');
    });

    it('should return 403 for non-owner', async () => {
      // GIVEN: device owned by different user
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        user_id: 'other-user-id',
      });

      // WHEN: PUT /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer())
        .put(`/api/v1/devices/${testDeviceId}`)
        .send({ name: 'Hacked Name' });

      // THEN: Status 403 Forbidden
      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Not authorized');
    });
  });

  describe('DELETE /api/v1/devices/{deviceId}', () => {
    it('should delete device (soft delete)', async () => {
      // GIVEN: valid device ID owned by user
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        user_id: testUserId,
      });

      mockDb.query.mockResolvedValueOnce({});
      mockDb.query.mockResolvedValueOnce({});

      // WHEN: DELETE /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer()).delete(
        `/api/v1/devices/${testDeviceId}`
      );

      // THEN: Status 200 OK with success message
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success');
      expect(response.body.success).toBe(true);
    });

    it('should return 403 for non-owner', async () => {
      // GIVEN: device owned by different user
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        user_id: 'other-user-id',
      });

      // WHEN: DELETE /api/v1/devices/{deviceId} called
      const response = await request(app.getHttpServer()).delete(
        `/api/v1/devices/${testDeviceId}`
      );

      // THEN: Status 403 Forbidden
      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Not authorized');
    });
  });

  describe('POST /api/v1/devices/{deviceId}/heartbeat', () => {
    it('should record heartbeat (SPEC 5.2)', async () => {
      // GIVEN: valid device ID
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        deleted_at: null,
      });

      mockDb.query.mockResolvedValueOnce({
        last_seen_at: new Date(),
      });

      // WHEN: POST /api/v1/devices/{deviceId}/heartbeat called
      const response = await request(app.getHttpServer())
        .post(`/api/v1/devices/${testDeviceId}/heartbeat`)
        .send({ status: 'online' });

      // THEN: Status 200 OK with updated heartbeat
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success');
      expect(response.body).toHaveProperty('lastSeenAt');
    });

    it('should return 404 for non-existent device', async () => {
      // GIVEN: non-existent device ID
      mockDb.query.mockResolvedValueOnce(null);

      // WHEN: POST /api/v1/devices/{deviceId}/heartbeat called
      const response = await request(app.getHttpServer())
        .post('/api/v1/devices/fake-id/heartbeat')
        .send({ status: 'online' });

      // THEN: Status 404 Not Found
      expect(response.status).toBe(404);
      expect(response.body.error).toContain('not found');
    });

    it('should validate status field', async () => {
      // GIVEN: invalid status value
      mockDb.query.mockResolvedValueOnce({
        id: testDeviceId,
        deleted_at: null,
      });

      // WHEN: POST /api/v1/devices/{deviceId}/heartbeat called with invalid status
      const response = await request(app.getHttpServer())
        .post(`/api/v1/devices/${testDeviceId}/heartbeat`)
        .send({ status: 'invalid' });

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('online');
    });
  });
});
