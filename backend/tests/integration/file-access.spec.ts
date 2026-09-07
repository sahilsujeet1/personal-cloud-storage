/**
 * File Access Service Integration Tests
 * TDD: SPECS.md → Module 6 → File Access Service
 *
 * Tests for:
 * - listFolders() - Spec 6.1: Folder Listing
 * - listFiles() - Spec 6.2: File Listing
 * - downloadFile() - Spec 6.3: File Streaming
 * - downloadZip() - Spec 6.4: Batch ZIP Downloads
 * - search() - Spec 6.5: Full-Text Search
 */

import { FileAccessService } from '../../src/modules/storage/file-access.service';
import {
  PermissionDeniedError,
} from '../../src/modules/storage/storage.types';

describe('FileAccessService (Integration Tests)', () => {
  let service: FileAccessService;

  // Mock database
  const mockDb = {
    query: jest.fn(),
  };

  // Test data
  const testUserId = 'user-123-uuid';
  const testDriveId = 'drive-789-uuid';
  const testFolderId = 'folder-abc-uuid';

  beforeAll(() => {
    service = new FileAccessService(mockDb);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ================================================================================
  // SPEC 6.1: Folder Listing
  // ================================================================================

  describe('FileAccessService.listFolders() - Spec 6.1', () => {
    it('should list subfolders with pagination (20 per page)', async () => {
      // GIVEN: folder with 50 subfolders
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4) Breadcrumbs (x20)
      mockDb.query.mockResolvedValueOnce([
        // 1) Folder access verification
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '50' }); // 2) Count subfolders

      const subfolders = Array.from({ length: 20 }, (_, i) => ({
        id: `subfolder-${i}`,
        name: `Folder ${i}`,  // SQL alias: folder_name as name
        path: `/parent/folder-${i}`,  // SQL alias: folder_path as path
        is_password_protected: false,
        parent_folder_id: testFolderId,
      }));
      mockDb.query.mockResolvedValueOnce(subfolders); // 3) List subfolders

      // 4) For breadcrumbs (one call per folder)
      mockDb.query.mockResolvedValue({ id: testFolderId, folder_name: 'Root', parent_folder_id: null });

      // WHEN: listFolders called with pagination
      const response = await service.listFolders(testUserId, testFolderId, {
        limit: 20,
        offset: 0,
      });

      // THEN: return paginated response
      expect(response.folders).toHaveLength(20);
      expect(response.total).toBe(50);
      expect(response.hasMore).toBe(true);
      expect(response.folders[0]).toHaveProperty('id');
      expect(response.folders[0]).toHaveProperty('name');
      expect(response.folders[0]).toHaveProperty('breadcrumbs');
    });

    it('should enforce 20 item default with max 100 limit', async () => {
      // GIVEN: request with no limit specified
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '5' });
      mockDb.query.mockResolvedValueOnce([]); // Empty list (no folders)
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called without limit
      await service.listFolders(testUserId, testFolderId);

      // THEN: should use DEFAULT_PAGE_SIZE (20)
      expect(mockDb.query).toHaveBeenCalledWith(
        expect.stringContaining('LIMIT'),
        expect.arrayContaining([expect.anything(), 20, 0])
      );
    });

    it('should cap max limit to 100 results', async () => {
      // GIVEN: request with limit > 100
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List
      mockDb.query.mockResolvedValueOnce([{ id: testFolderId, drive_id: testDriveId }]);
      mockDb.query.mockResolvedValueOnce({ total: '200' });
      mockDb.query.mockResolvedValueOnce([]); // Empty list
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called with limit 200
      await service.listFolders(testUserId, testFolderId, { limit: 200 });

      // THEN: should cap to MAX_RESULTS (100)
      expect(mockDb.query).toHaveBeenCalledWith(
        expect.stringContaining('LIMIT'),
        expect.arrayContaining([expect.anything(), 100, 0])
      );
    });

    it('should check READ permission before listing', async () => {
      // GIVEN: user without READ permission
      mockDb.query.mockResolvedValueOnce(null); // verifyFolderAccess returns null

      // WHEN: listFolders called
      // THEN: throw PermissionDeniedError
      await expect(service.listFolders(testUserId, testFolderId)).rejects.toThrow(
        PermissionDeniedError
      );
    });

    it('should build folder hierarchy with breadcrumbs', async () => {
      // GIVEN: nested folder structure
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4+) Breadcrumbs
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '1' });
      mockDb.query.mockResolvedValueOnce([
        {
          id: 'deep-subfolder',
          name: 'Deep Folder',  // SQL alias
          path: '/root/parent/deep',  // SQL alias
          is_password_protected: false,
          parent_folder_id: testFolderId,
        },
      ]);

      // Setup breadcrumb traversal
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb query - return parent, then null for end of chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called
      const response = await service.listFolders(testUserId, testFolderId);

      // THEN: folders have breadcrumbs
      expect(response.folders[0]).toHaveProperty('breadcrumbs');
      expect(Array.isArray(response.folders[0].breadcrumbs)).toBe(true);
    });

    it('should show password-protected folder status', async () => {
      // GIVEN: password-protected folder exists
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4) Breadcrumbs
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '1' });
      mockDb.query.mockResolvedValueOnce([
        {
          id: 'protected-folder',
          name: 'Secure Folder',  // SQL alias
          path: '/root/secure',  // SQL alias
          is_password_protected: true,
          parent_folder_id: testFolderId,
        },
      ]);
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called
      const response = await service.listFolders(testUserId, testFolderId);

      // THEN: return password-protected status
      expect(response.folders[0].isPasswordProtected).toBe(true);
      expect(response.folders[0].requiresPassword).toBe(true);
    });

    it('should exclude soft-deleted folders', async () => {
      // GIVEN: folders include deleted ones
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4) Breadcrumbs (x3)
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '5' });
      // Only 3 active (non-deleted) folders returned
      mockDb.query.mockResolvedValueOnce([
        { id: 'folder-1', name: 'Active 1', path: '/path/1', is_password_protected: false, parent_folder_id: testFolderId },
        { id: 'folder-2', name: 'Active 2', path: '/path/2', is_password_protected: false, parent_folder_id: testFolderId },
        { id: 'folder-3', name: 'Active 3', path: '/path/3', is_password_protected: false, parent_folder_id: testFolderId },
      ]);
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called
      const response = await service.listFolders(testUserId, testFolderId);

      // THEN: only active folders returned
      expect(response.folders).toHaveLength(3);
      // Verify deleted_at IS NULL is in query
      expect(mockDb.query).toHaveBeenCalledWith(
        expect.stringContaining('deleted_at IS NULL'),
        expect.anything()
      );
    });

    it('should handle empty folder (no subfolders)', async () => {
      // GIVEN: folder with no subfolders
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '0' });
      mockDb.query.mockResolvedValueOnce([]); // Empty list

      // WHEN: listFolders called
      const response = await service.listFolders(testUserId, testFolderId);

      // THEN: return empty response with correct metadata
      expect(response.folders).toHaveLength(0);
      expect(response.total).toBe(0);
      expect(response.hasMore).toBe(false);
    });

    it('should calculate hasMore correctly', async () => {
      // GIVEN: 50 total folders, requesting first 20
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4) Breadcrumbs (x20)
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '50' });
      mockDb.query.mockResolvedValueOnce(Array(20).fill({
        id: 'folder-id',
        name: 'Folder',  // SQL alias
        path: '/path',  // SQL alias
        is_password_protected: false,
        parent_folder_id: testFolderId,
      }));
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called with offset 0, limit 20
      const response = await service.listFolders(testUserId, testFolderId, {
        limit: 20,
        offset: 0,
      });

      // THEN: hasMore should be true (20 < 50)
      expect(response.hasMore).toBe(true);

      // WHEN: listFolders called with offset 40 (last 10)
      jest.clearAllMocks();
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '50' });
      mockDb.query.mockResolvedValueOnce(Array(10).fill({
        id: 'folder-id',
        name: 'Folder',  // SQL alias
        path: '/path',  // SQL alias
        is_password_protected: false,
        parent_folder_id: testFolderId,
      }));
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      const response2 = await service.listFolders(testUserId, testFolderId, {
        limit: 20,
        offset: 40,
      });

      // THEN: hasMore should be false (40 + 10 >= 50)
      expect(response2.hasMore).toBe(false);
    });

    it('should handle pagination boundaries correctly', async () => {
      // GIVEN: 100 total folders
      // Mock order: 1) verifyFolderAccess, 2) Count, 3) List, 4) Breadcrumbs (x20)
      mockDb.query.mockResolvedValueOnce([
        { id: testFolderId, drive_id: testDriveId }
      ]);
      mockDb.query.mockResolvedValueOnce({ total: '100' });
      mockDb.query.mockResolvedValueOnce(Array(20).fill({
        id: 'folder-id',
        name: 'Folder',  // SQL alias
        path: '/path',  // SQL alias
        is_password_protected: false,
        parent_folder_id: testFolderId,
      }));
      mockDb.query.mockImplementation((query) => {
        // Breadcrumb traversal query - return null to end chain
        if (query.includes('SELECT id, folder_name, parent_folder_id FROM folders WHERE id =')) {
          return Promise.resolve(null);
        }
        throw new Error(`Unhandled query: ${query.substring(0, 50)}...`);
      });

      // WHEN: listFolders called multiple times
      const response = await service.listFolders(testUserId, testFolderId, { offset: 0, limit: 20 });
      expect(response.folders).toHaveLength(20);
    });
  });

  // ================================================================================
  // SPEC 6.2: File Listing (to be implemented)
  // ================================================================================

  describe('FileAccessService.listFiles() - Spec 6.2', () => {
    it('should list files with pagination', async () => {
      // TDD: Write test before implementation
      // GIVEN: folder with 30 files
      // WHEN: listFiles(folderId, limit=20)
      // THEN: return 20 files with pagination metadata
      expect(true).toBe(true); // Placeholder for TDD
    });
  });

  // ================================================================================
  // SPEC 6.3: File Streaming (to be implemented)
  // ================================================================================

  describe('FileAccessService.downloadFile() - Spec 6.3', () => {
    it('should stream file content', async () => {
      // TDD: Write test before implementation
      // GIVEN: file exists and user has READ permission
      // WHEN: downloadFile(fileId)
      // THEN: return readable stream with Content-Type header
      expect(true).toBe(true); // Placeholder for TDD
    });
  });

  // ================================================================================
  // SPEC 6.4: ZIP Downloads (to be implemented)
  // ================================================================================

  describe('FileAccessService.downloadZip() - Spec 6.4', () => {
    it('should create ZIP archive from multiple files', async () => {
      // TDD: Write test before implementation
      // GIVEN: multiple file IDs
      // WHEN: downloadZip(fileIds)
      // THEN: return ZIP stream with files
      expect(true).toBe(true); // Placeholder for TDD
    });
  });

  // ================================================================================
  // SPEC 6.5: Search (to be implemented)
  // ================================================================================

  describe('FileAccessService.search() - Spec 6.5', () => {
    it('should search files by name', async () => {
      // TDD: Write test before implementation
      // GIVEN: files with searchable names
      // WHEN: search(query)
      // THEN: return matching files with pagination
      expect(true).toBe(true); // Placeholder for TDD
    });
  });
});
