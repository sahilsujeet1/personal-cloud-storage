/**
 * Drive Detection Types
 * TypeScript interfaces for drive enumeration and file system operations
 */

export interface Drive {
  mountPoint: string;
  driveName: string;
  totalSizeBytes: number;
  usedSizeBytes: number;
  fileSystem: string;
  isSystemDrive: boolean;
  isAccessible: boolean;
}

export interface DriveDetectionResult {
  drives: Drive[];
  detectedAt: Date;
  operatingSystem: 'WINDOWS' | 'MACOS' | 'LINUX';
}

export interface DriveStatistics {
  totalDrives: number;
  totalCapacityBytes: number;
  usedCapacityBytes: number;
  availableCapacityBytes: number;
  systemDriveCount: number;
}

// Custom error types

export class DriveDetectionError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DriveDetectionError';
  }
}

export class DriveAccessError extends DriveDetectionError {
  constructor(drivePath: string) {
    super(`Cannot access drive: ${drivePath}`, 'DRIVE_ACCESS_ERROR');
  }
}

export class NoDriversFoundError extends DriveDetectionError {
  constructor() {
    super('No accessible drives found on this system', 'NO_DRIVES_FOUND');
  }
}

export class UnsupportedOperatingSystemError extends DriveDetectionError {
  constructor(os: string) {
    super(`Unsupported operating system: ${os}`, 'UNSUPPORTED_OS');
  }
}
