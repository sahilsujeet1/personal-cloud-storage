/**
 * Storage Controller Integration Tests
 * TDD: SPECS.md → Module 6 → Storage REST Endpoints
 *
 * Tests for:
 * - GET /api/v1/storage/folders/:folderId - Spec 6.1: Folder Listing
 * - GET /api/v1/storage/folders/:folderId/files - Spec 6.2: File Listing
 * - GET /api/v1/storage/files/:fileId/download - Spec 6.3: File Streaming
 * - POST /api/v1/storage/zip - Spec 6.4: Batch ZIP Downloads
 * - GET /api/v1/storage/search - Spec 6.5: Full-Text Search
 */

import { StorageController } from '../../src/modules/storage/storage.controller';

describe('StorageController (Integration Tests)', () => {
  let controller: StorageController;

  // Mock service
  const mockFileAccessService = {
    listFolders: jest.fn(),
    listFiles: jest.fn(),
    downloadFile: jest.fn(),
    downloadZip: jest.fn(),
    search: jest.fn(),
  };

  // Mock request object
  const mockRequest = {
    user: {
      userId: 'user-123-uuid',
    },
  };

  beforeAll(() => {
    controller = new StorageController(mockFileAccessService as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ================================================================================
  // SPEC 6.1: Folder Listing
  // ================================================================================

  describe('StorageController.listFolders() - Spec 6.1', () => {
    it('should call service.listFolders with correct parameters', async () => {
      // GIVEN: folder listing request
      const folderId = 'folder-123';
      const limit = 20;
      const offset = 0;

      mockFileAccessService.listFolders.mockResolvedValue({
        folders: [],
        total: 5,
        hasMore: false,
      });

      // WHEN: listFolders called
      const result = await controller.listFolders(mockRequest, folderId, limit, offset);

      // THEN: service called with correct params
      expect(mockFileAccessService.listFolders).toHaveBeenCalledWith(
        'user-123-uuid',
        folderId,
        {
          limit: limit ? parseInt(String(limit)) : undefined,
          offset: offset ? parseInt(String(offset)) : undefined,
        }
      );
      expect(result.total).toBe(5);
    });

    it('should handle missing query parameters', async () => {
      // GIVEN: no limit/offset provided
      const folderId = 'folder-123';

      mockFileAccessService.listFolders.mockResolvedValue({
        folders: [],
        total: 5,
        hasMore: false,
      });

      // WHEN: listFolders called without params
      await controller.listFolders(mockRequest, folderId, undefined, undefined);

      // THEN: service called with undefined values
      expect(mockFileAccessService.listFolders).toHaveBeenCalledWith(
        'user-123-uuid',
        folderId,
        { limit: undefined, offset: undefined }
      );
    });
  });

  // ================================================================================
  // SPEC 6.2: File Listing
  // ================================================================================

  describe('StorageController.listFiles() - Spec 6.2', () => {
    it('should call service.listFiles with correct parameters', async () => {
      // GIVEN: file listing request
      const folderId = 'folder-123';
      const limit = 20;
      const offset = 0;
      const mimeType = 'image/*';
      const sort = 'name_asc';

      mockFileAccessService.listFiles.mockResolvedValue({
        files: [],
        total: 30,
        hasMore: true,
      });

      // WHEN: listFiles called
      const result = await controller.listFiles(
        mockRequest,
        folderId,
        limit,
        offset,
        mimeType,
        sort
      );

      // THEN: service called with correct params
      expect(mockFileAccessService.listFiles).toHaveBeenCalledWith(
        'user-123-uuid',
        folderId,
        {
          limit: limit ? parseInt(String(limit)) : undefined,
          offset: offset ? parseInt(String(offset)) : undefined,
          mimeType,
          sort,
        }
      );
      expect(result.total).toBe(30);
    });

    it('should support optional filters', async () => {
      // GIVEN: request with only required params
      const folderId = 'folder-123';

      mockFileAccessService.listFiles.mockResolvedValue({
        files: [],
        total: 30,
        hasMore: false,
      });

      // WHEN: listFiles called without optional params
      await controller.listFiles(mockRequest, folderId, undefined, undefined, undefined, undefined);

      // THEN: service called with undefined for optional params
      expect(mockFileAccessService.listFiles).toHaveBeenCalledWith(
        'user-123-uuid',
        folderId,
        { limit: undefined, offset: undefined, mimeType: undefined, sort: undefined }
      );
    });
  });

  // ================================================================================
  // SPEC 6.3: File Streaming
  // ================================================================================

  describe('StorageController.downloadFile() - Spec 6.3', () => {
    it('should call service.downloadFile and pipe stream to response', async () => {
      // GIVEN: file download request
      const fileId = 'file-123';
      const password = 'secret';

      // Mock stream
      const mockStream = {
        pipe: jest.fn().mockReturnValue({} as any),
      };

      mockFileAccessService.downloadFile.mockResolvedValue({
        stream: mockStream,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Length': '1024',
        },
      });

      // Mock response
      const mockRes = {
        setHeader: jest.fn(),
      } as any;

      // WHEN: downloadFile called
      await controller.downloadFile(mockRequest, mockRes, fileId, password);

      // THEN: service called with correct params
      expect(mockFileAccessService.downloadFile).toHaveBeenCalledWith(
        'user-123-uuid',
        fileId,
        password
      );

      // AND: headers set and stream piped
      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
      expect(mockStream.pipe).toHaveBeenCalledWith(mockRes);
    });

    it('should handle optional password parameter', async () => {
      // GIVEN: file download without password
      const fileId = 'file-123';

      const mockStream = {
        pipe: jest.fn(),
      };

      mockFileAccessService.downloadFile.mockResolvedValue({
        stream: mockStream,
        headers: { 'Content-Type': 'text/plain' },
      });

      const mockRes = {
        setHeader: jest.fn(),
      } as any;

      // WHEN: downloadFile called without password
      await controller.downloadFile(mockRequest, mockRes, fileId, undefined);

      // THEN: service called with undefined password
      expect(mockFileAccessService.downloadFile).toHaveBeenCalledWith(
        'user-123-uuid',
        fileId,
        undefined
      );
    });
  });

  // ================================================================================
  // SPEC 6.4: ZIP Downloads
  // ================================================================================

  describe('StorageController.downloadZip() - Spec 6.4', () => {
    it('should call service.downloadZip and pipe ZIP stream to response', async () => {
      // GIVEN: ZIP download request
      const fileIds = ['file-1', 'file-2', 'file-3'];
      const body = { fileIds };

      const mockStream = {
        pipe: jest.fn(),
      };

      mockFileAccessService.downloadZip.mockResolvedValue({
        stream: mockStream,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="archive.zip"',
        },
      });

      const mockRes = {
        setHeader: jest.fn(),
      } as any;

      // WHEN: downloadZip called
      await controller.downloadZip(mockRequest, mockRes, body);

      // THEN: service called with correct fileIds
      expect(mockFileAccessService.downloadZip).toHaveBeenCalledWith('user-123-uuid', fileIds);

      // AND: headers set and stream piped
      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/zip');
      expect(mockStream.pipe).toHaveBeenCalledWith(mockRes);
    });

    it('should handle empty file list', async () => {
      // GIVEN: ZIP request with empty fileIds
      const body = { fileIds: [] };

      const mockStream = {
        pipe: jest.fn(),
      };

      mockFileAccessService.downloadZip.mockResolvedValue({
        stream: mockStream,
        headers: { 'Content-Type': 'application/zip' },
      });

      const mockRes = {
        setHeader: jest.fn(),
      } as any;

      // WHEN: downloadZip called with empty list
      await controller.downloadZip(mockRequest, mockRes, body);

      // THEN: service still called
      expect(mockFileAccessService.downloadZip).toHaveBeenCalledWith('user-123-uuid', []);
    });
  });

  // ================================================================================
  // SPEC 6.5: Search
  // ================================================================================

  describe('StorageController.search() - Spec 6.5', () => {
    it('should call service.search with correct parameters', async () => {
      // GIVEN: search request
      const query = 'financial';
      const driveId = 'drive-456';
      const mimeType = 'application/pdf';
      const limit = 100;
      const offset = 0;

      mockFileAccessService.search.mockResolvedValue({
        results: [],
        total: 5,
        hasMore: false,
      });

      // WHEN: search called
      const result = await controller.search(
        mockRequest,
        query,
        driveId,
        mimeType,
        limit,
        offset
      );

      // THEN: service called with correct params
      expect(mockFileAccessService.search).toHaveBeenCalledWith('user-123-uuid', driveId, {
        query,
        mimeType,
        limit: limit ? parseInt(String(limit)) : undefined,
        offset: offset ? parseInt(String(offset)) : undefined,
      });
      expect(result.total).toBe(5);
    });

    it('should handle search without MIME type filter', async () => {
      // GIVEN: search request without mimeType
      const query = 'report';
      const driveId = 'drive-456';

      mockFileAccessService.search.mockResolvedValue({
        results: [],
        total: 10,
        hasMore: false,
      });

      // WHEN: search called without mimeType
      const result = await controller.search(mockRequest, query, driveId, undefined, undefined, undefined);

      // THEN: service called with mimeType as undefined
      expect(mockFileAccessService.search).toHaveBeenCalledWith('user-123-uuid', driveId, {
        query,
        mimeType: undefined,
        limit: undefined,
        offset: undefined,
      });
      expect(result.total).toBe(10);
    });
  });
});
