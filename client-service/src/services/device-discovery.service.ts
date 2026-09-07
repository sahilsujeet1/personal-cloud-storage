/**
 * Device Discovery Service
 * TDD Implementation: SPECS.md → Module 3 → Drive Detection
 *
 * Handles:
 * - Windows drive enumeration (C:\, D:\, etc.)
 * - macOS volume detection (/Volumes/...)
 * - Linux mount point discovery (/home, /mnt/...)
 * - Drive space calculation (total, used, available)
 * - File system type detection (NTFS, ext4, APFS, FAT32, etc.)
 * - System drive identification
 * - Error handling for disconnected/inaccessible drives
 */

import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import * as util from 'util';
import {
  Drive,
  DriveDetectionResult,
  DriveStatistics,
  DriveAccessError,
  NoDriversFoundError,
  UnsupportedOperatingSystemError,
} from '../types/drive.types';

const execAsync = util.promisify(child_process.exec);

export class DeviceDiscoveryService {
  /**
   * Detect all mounted drives on the system
   * SPEC: SPECS.md → Module 3 → Spec 3.1
   *
   * Supports:
   * - Windows: Drive letters (C:\, D:\, etc.)
   * - macOS: /Volumes mount points
   * - Linux: /home, /mnt, /media, etc.
   *
   * @throws UnsupportedOperatingSystemError if OS not supported
   * @throws NoDriversFoundError if no drives detected
   * @throws DriveAccessError if drive access fails
   */
  async detectDrives(): Promise<DriveDetectionResult> {
    const operatingSystem = this.getOperatingSystem();

    let drives: Drive[] = [];

    try {
      switch (operatingSystem) {
        case 'WINDOWS':
          drives = await this.detectWindowsDrives();
          break;
        case 'MACOS':
          drives = await this.detectMacOSDrives();
          break;
        case 'LINUX':
          drives = await this.detectLinuxDrives();
          break;
        default:
          throw new UnsupportedOperatingSystemError(os.platform());
      }
    } catch (error) {
      if (
        error instanceof DriveAccessError ||
        error instanceof NoDriversFoundError ||
        error instanceof UnsupportedOperatingSystemError
      ) {
        throw error;
      }
      throw new DriveAccessError('unknown');
    }

    if (drives.length === 0) {
      throw new NoDriversFoundError();
    }

    return {
      drives,
      detectedAt: new Date(),
      operatingSystem,
    };
  }

  /**
   * Get drive statistics
   * Useful for UI summary of storage capacity
   */
  async getDriveStatistics(): Promise<DriveStatistics> {
    const result = await this.detectDrives();
    const drives = result.drives;

    let totalCapacityBytes = 0;
    let usedCapacityBytes = 0;
    let systemDriveCount = 0;

    for (const drive of drives) {
      totalCapacityBytes += drive.totalSizeBytes;
      usedCapacityBytes += drive.usedSizeBytes;
      if (drive.isSystemDrive) {
        systemDriveCount++;
      }
    }

    return {
      totalDrives: drives.length,
      totalCapacityBytes,
      usedCapacityBytes,
      availableCapacityBytes: totalCapacityBytes - usedCapacityBytes,
      systemDriveCount,
    };
  }

  /**
   * Detect Windows drives (C:\, D:\, etc.)
   * Uses Windows API through Node.js fs module
   * @private
   */
  private async detectWindowsDrives(): Promise<Drive[]> {
    const drives: Drive[] = [];
    const driveLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

    // Check each drive letter
    for (const letter of driveLetters) {
      const drivePath = `${letter}:\\`;

      try {
        // Check if drive is accessible
        const stats = await this.getDirectoryStats(drivePath);

        // Get Windows drive info
        const driveInfo = await this.getWindowsDriveInfo(drivePath);

        drives.push({
          mountPoint: drivePath,
          driveName: `${letter}:`,
          totalSizeBytes: driveInfo.totalSizeBytes,
          usedSizeBytes: driveInfo.usedSizeBytes,
          fileSystem: driveInfo.fileSystem,
          isSystemDrive: letter === 'C', // C:\ is typically system drive
          isAccessible: true,
        });
      } catch (error) {
        // Drive not accessible, skip it
        if ((error as any).code === 'ENOENT' || (error as any).code === 'EACCES') {
          // Drive doesn't exist or not accessible
          continue;
        }
      }
    }

    return drives;
  }

  /**
   * Detect macOS volumes (/Volumes/...)
   * @private
   */
  private async detectMacOSDrives(): Promise<Drive[]> {
    const drives: Drive[] = [];
    const volumesPath = '/Volumes';

    try {
      const volumeNames = fs.readdirSync(volumesPath);

      for (const volumeName of volumeNames) {
        const volumePath = path.join(volumesPath, volumeName);

        try {
          // Check if accessible
          const stats = await this.getDirectoryStats(volumePath);

          // Get macOS volume info
          const volumeInfo = await this.getMacOSVolumeInfo(volumePath);

          drives.push({
            mountPoint: volumePath,
            driveName: volumeName,
            totalSizeBytes: volumeInfo.totalSizeBytes,
            usedSizeBytes: volumeInfo.usedSizeBytes,
            fileSystem: volumeInfo.fileSystem,
            isSystemDrive: volumeName === 'Macintosh HD' || volumeName.includes('System'),
            isAccessible: true,
          });
        } catch (error) {
          // Volume not accessible, skip
          continue;
        }
      }
    } catch (error) {
      // /Volumes not readable
      throw new DriveAccessError(volumesPath);
    }

    return drives;
  }

  /**
   * Detect Linux mount points (/home, /mnt, /media, etc.)
   * @private
   */
  private async detectLinuxDrives(): Promise<Drive[]> {
    const drives: Drive[] = [];

    try {
      // Read /etc/mtab or /proc/mounts for mount points
      const mountsFile = fs.existsSync('/etc/mtab') ? '/etc/mtab' : '/proc/mounts';
      const mounts = fs.readFileSync(mountsFile, 'utf-8').split('\n');

      const processedPaths = new Set<string>();

      for (const mountLine of mounts) {
        if (!mountLine.trim()) continue;

        const parts = mountLine.split(/\s+/);
        if (parts.length < 3) continue;

        const device = parts[0];
        const mountPoint = parts[1];
        const fileSystem = parts[2];

        // Skip special file systems and duplicate mount points
        if (this.isSpecialFileSystem(fileSystem) || processedPaths.has(mountPoint)) {
          continue;
        }

        try {
          // Skip if not accessible
          const stats = await this.getDirectoryStats(mountPoint);

          // Get Linux mount info
          const mountInfo = await this.getLinuxMountInfo(mountPoint, device);

          processedPaths.add(mountPoint);

          drives.push({
            mountPoint,
            driveName: path.basename(device),
            totalSizeBytes: mountInfo.totalSizeBytes,
            usedSizeBytes: mountInfo.usedSizeBytes,
            fileSystem,
            isSystemDrive: mountPoint === '/' || mountPoint.startsWith('/boot'),
            isAccessible: true,
          });
        } catch (error) {
          // Mount point not accessible, skip
          continue;
        }
      }
    } catch (error) {
      throw new DriveAccessError('/etc/mtab or /proc/mounts');
    }

    return drives;
  }

  /**
   * Get directory stats (size information) for Windows
   * @private
   */
  private async getWindowsDriveInfo(
    drivePath: string
  ): Promise<{ totalSizeBytes: number; usedSizeBytes: number; fileSystem: string }> {
    try {
      // Use Windows fsutil command to get volume info
      const { stdout } = await execAsync(`fsutil volume diskfree ${drivePath.slice(0, 2)}`, {
        shell: 'powershell.exe',
      });

      // Parse output: "Total Clusters: XXX\nFree Clusters: YYY\nBytes per Cluster: ZZZ"
      const lines = stdout.split('\n');
      const totalMatch = lines.find((line) => line.includes('Total Clusters'));
      const freeMatch = lines.find((line) => line.includes('Free Clusters'));
      const bytesMatch = lines.find((line) => line.includes('Bytes per Cluster'));

      if (!totalMatch || !freeMatch || !bytesMatch) {
        // Fallback to statfs
        return this.getStatfsInfo(drivePath);
      }

      const totalClusters = parseInt(totalMatch.split(':')[1].trim());
      const freeClusters = parseInt(freeMatch.split(':')[1].trim());
      const bytesPerCluster = parseInt(bytesMatch.split(':')[1].trim());

      const totalSizeBytes = totalClusters * bytesPerCluster;
      const usedSizeBytes = totalSizeBytes - freeClusters * bytesPerCluster;

      // Get file system type
      const { stdout: fsOutput } = await execAsync(
        `Get-Volume -DriveLetter ${drivePath[0]} | Select-Object -ExpandProperty FileSystem`,
        { shell: 'powershell.exe' }
      );

      return {
        totalSizeBytes,
        usedSizeBytes,
        fileSystem: fsOutput.trim() || 'NTFS',
      };
    } catch (error) {
      // Fallback
      return this.getStatfsInfo(drivePath);
    }
  }

  /**
   * Get volume info for macOS
   * @private
   */
  private async getMacOSVolumeInfo(
    volumePath: string
  ): Promise<{ totalSizeBytes: number; usedSizeBytes: number; fileSystem: string }> {
    try {
      const { stdout } = await execAsync(`df -B1 "${volumePath}" | tail -1`);
      const parts = stdout.split(/\s+/);

      if (parts.length < 4) {
        return this.getStatfsInfo(volumePath);
      }

      const totalSizeBytes = parseInt(parts[1]);
      const usedSizeBytes = parseInt(parts[2]);

      // Get file system type
      const { stdout: fsOutput } = await execAsync(
        `diskutil info "${volumePath}" | grep "Type (Bundle)" | awk '{print $NF}'`
      );

      return {
        totalSizeBytes,
        usedSizeBytes,
        fileSystem: fsOutput.trim() || 'APFS',
      };
    } catch (error) {
      return this.getStatfsInfo(volumePath);
    }
  }

  /**
   * Get mount info for Linux
   * @private
   */
  private async getLinuxMountInfo(
    mountPoint: string,
    device: string
  ): Promise<{ totalSizeBytes: number; usedSizeBytes: number }> {
    try {
      const { stdout } = await execAsync(`df -B1 "${mountPoint}" | tail -1`);
      const parts = stdout.split(/\s+/);

      if (parts.length < 4) {
        return this.getStatfsInfo(mountPoint);
      }

      const totalSizeBytes = parseInt(parts[1]);
      const usedSizeBytes = parseInt(parts[2]);

      return {
        totalSizeBytes,
        usedSizeBytes,
      };
    } catch (error) {
      return this.getStatfsInfo(mountPoint);
    }
  }

  /**
   * Get directory statistics (fallback method)
   * Uses Node.js fs.statfs (available in Node 13.2.0+)
   * @private
   */
  private getStatfsInfo(dirPath: string): {
    totalSizeBytes: number;
    usedSizeBytes: number;
  } {
    try {
      const stats = fs.statfsSync(dirPath);
      const blockSize = stats.bsize;
      const totalSizeBytes = stats.blocks * blockSize;
      const availableSizeBytes = stats.bavail * blockSize;
      const usedSizeBytes = totalSizeBytes - availableSizeBytes;

      return {
        totalSizeBytes,
        usedSizeBytes,
      };
    } catch (error) {
      // If statfs fails, return minimal info
      return {
        totalSizeBytes: 0,
        usedSizeBytes: 0,
      };
    }
  }

  /**
   * Get directory stats synchronously
   * @private
   */
  private async getDirectoryStats(dirPath: string): Promise<fs.Stats> {
    return new Promise((resolve, reject) => {
      fs.stat(dirPath, (err, stats) => {
        if (err) {
          reject(err);
        } else {
          resolve(stats);
        }
      });
    });
  }

  /**
   * Detect operating system
   * @private
   */
  private getOperatingSystem(): 'WINDOWS' | 'MACOS' | 'LINUX' {
    const platform = os.platform();

    switch (platform) {
      case 'win32':
        return 'WINDOWS';
      case 'darwin':
        return 'MACOS';
      case 'linux':
        return 'LINUX';
      default:
        throw new UnsupportedOperatingSystemError(platform);
    }
  }

  /**
   * Check if file system is special (not a real storage device)
   * @private
   */
  private isSpecialFileSystem(fileSystem: string): boolean {
    const specialFileSystems = [
      'sysfs',
      'proc',
      'devtmpfs',
      'tmpfs',
      'cgroup',
      'cgroup2',
      'pstore',
      'bpf',
      'efivarfs',
      'fuse.gvfsd-fuse',
      'squashfs',
    ];

    return specialFileSystems.includes(fileSystem);
  }
}
