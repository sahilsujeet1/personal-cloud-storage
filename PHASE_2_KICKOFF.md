# Phase 2 Kickoff: Storage Access Module

**Status**: ✅ Phase 1 Complete - Phase 2 Foundation Ready  
**Date**: 2026-09-07  
**Duration**: Weeks 4-6 (estimated)  
**Phase**: Phase 2 - Storage Access

---

## Phase 2 Overview

**Goals**:
- Implement file and folder access services
- Build REST endpoints for browsing and downloading files
- Support password protection
- Add search functionality
- Enable batch downloads (ZIP)
- Implement audit logging

**Modules**:
- Module 6: File Access Service (4 specs)

---

## Foundation Work Completed

### Database Migrations (2 new tables)

#### 006_create_folders_table.sql ✅
```sql
CREATE TABLE folders (
  id UUID PRIMARY KEY,
  drive_id UUID REFERENCES drives,
  parent_folder_id UUID REFERENCES folders (self-referential),
  folder_name VARCHAR(255),
  folder_path VARCHAR(1000),
  is_password_protected BOOLEAN,
  password_hash VARCHAR(255),
  ...
)
```

**Features**:
- Hierarchical folder structure
- Self-referential parent_folder_id
- Optional password protection
- Soft delete support
- Unique path constraint per drive

**Indexes**:
- `idx_folders_drive_id`
- `idx_folders_parent_folder_id`
- `idx_folders_folder_path`

#### 007_create_files_table.sql ✅
```sql
CREATE TABLE files (
  id UUID PRIMARY KEY,
  folder_id UUID REFERENCES folders,
  file_name VARCHAR(255),
  file_path VARCHAR(1000),
  size_bytes BIGINT,
  mime_type VARCHAR(100),
  is_password_protected BOOLEAN,
  password_hash VARCHAR(255),
  file_hash VARCHAR(64),
  last_modified_at TIMESTAMP,
  ...
)
```

**Features**:
- File metadata (no content stored)
- Optional password protection
- SHA-256 file hash for deduplication
- MIME type detection
- Size in bytes
- Last modified tracking
- Soft delete support

**Indexes**:
- `idx_files_folder_id`
- `idx_files_file_path`
- `idx_files_mime_type`
- `idx_files_file_name_tsvector` (full-text search)

---

## Core Implementation Started

### Storage Types (storage.types.ts) ✅
Defined all DTOs and interfaces:
- `ListFoldersRequest/Response`
- `ListFilesRequest/Response`
- `SearchRequest/Response`
- `DownloadFileRequest`
- `DownloadZipRequest`
- Custom error classes (PasswordRequiredError, FileSizeLimitError, etc.)

### File Access Service (file-access.service.ts) ✅
Skeleton implemented with:
- `listFolders()` - List subfolders with pagination
- `listFiles()` - List files with filtering/sorting
- `downloadFile()` - Stream files with Range support
- `downloadZip()` - Batch ZIP downloads
- `search()` - Full-text file search
- Helper methods for permissions and breadcrumbs

---

## Phase 2 Task Breakdown

### Task 4.1: Folder Listing & Hierarchy
**Scope**: 1-2 days

**What to Build**:
- [x] Database schema (folders table)
- [ ] FolderService with listing logic
- [ ] Breadcrumb generation
- [ ] Pagination (20 per page default)
- [ ] Permission verification
- [ ] Password-protected folder handling
- [ ] Integration tests (10+ tests)
- [ ] REST endpoints

**Spec Reference**: SPECS.md → Module 6 → Spec 6.1

**Key Features**:
```
GET /api/v1/drives/{driveId}/folders
  - List subfolders with pagination
  - Show password-protected status
  - Include breadcrumbs
  - Verify READ permission
```

---

### Task 4.2: File Listing & Filtering
**Scope**: 1-2 days

**What to Build**:
- [x] Database schema (files table)
- [ ] File listing with pagination
- [ ] Sorting (name, size, modified date)
- [ ] MIME type filtering
- [ ] Permission checks
- [ ] Integration tests (10+ tests)
- [ ] REST endpoints

**Spec Reference**: SPECS.md → Module 6 → Spec 6.2

**Key Features**:
```
GET /api/v1/drives/{driveId}/folders/{folderId}/files
  - Pagination (20 per page)
  - Sorting options
  - MIME type filtering
  - Show password-protected status
```

---

### Task 4.3: File Download & Streaming
**Scope**: 2-3 days

**What to Build**:
- [ ] File streaming service
- [ ] 1MB chunk streaming
- [ ] Range request support (resumable downloads)
- [ ] Password verification for protected files
- [ ] Content-Type headers
- [ ] Audit logging
- [ ] Integration tests (10+ tests)
- [ ] REST endpoint

**Spec Reference**: SPECS.md → Module 6 → Spec 6.3

**Key Features**:
```
GET /api/v1/drives/{driveId}/files/{fileId}/download
  - Stream in 1MB chunks
  - Support Range headers (206 Partial Content)
  - Verify password if needed
  - Log access for audit
  - Proper Content-Type headers
```

---

### Task 4.4: Batch ZIP Downloads
**Scope**: 1 day

**What to Build**:
- [ ] ZIP archive streaming
- [ ] 2GB size limit check
- [ ] Permission verification per file
- [ ] Integration tests (5+ tests)
- [ ] REST endpoint

**Spec Reference**: SPECS.md → Module 6 → Spec 6.4

**Key Features**:
```
POST /api/v1/drives/{driveId}/files/download-zip
  - Request body: { fileIds: [...] }
  - Stream ZIP response
  - Check permission on each file
  - Enforce 2GB limit
```

---

### Task 4.5: Full-Text Search
**Scope**: 1 day

**What to Build**:
- [ ] Full-text search implementation
- [ ] MIME type filtering
- [ ] Pagination support
- [ ] Permission-aware results
- [ ] Integration tests (8+ tests)
- [ ] REST endpoint

**Spec Reference**: SPECS.md → Module 6 → Spec 6.5

**Key Features**:
```
GET /api/v1/drives/{driveId}/search
  - Full-text search by filename
  - MIME type filtering
  - Pagination
  - Only accessible files in results
```

---

## Implementation Roadmap

### Week 4 (Days 1-5)

**Day 1-2: Folder Listing**
- [ ] Write integration tests for listFolders()
- [ ] Implement folder listing logic
- [ ] Add breadcrumb functionality
- [ ] Create REST endpoint
- [ ] Tests passing

**Day 3-4: File Listing**
- [ ] Write integration tests for listFiles()
- [ ] Implement file listing with sorting
- [ ] Add MIME type filtering
- [ ] Create REST endpoint
- [ ] Tests passing

**Day 5: Integration & Review**
- [ ] Both endpoints working together
- [ ] Comprehensive testing
- [ ] Code review
- [ ] Documentation

### Week 5 (Days 6-10)

**Day 6-7: File Streaming**
- [ ] Write integration tests for downloadFile()
- [ ] Implement file streaming (1MB chunks)
- [ ] Add Range request support
- [ ] Implement password verification
- [ ] Tests passing

**Day 8-9: Batch & Search**
- [ ] Implement ZIP download
- [ ] Implement full-text search
- [ ] Integration tests
- [ ] REST endpoints

**Day 10: Testing & Optimization**
- [ ] Load testing
- [ ] Performance optimization
- [ ] Documentation

### Week 6 (Days 11-15)

**Day 11-13: Refinement**
- [ ] Bug fixes
- [ ] Edge cases
- [ ] Error handling
- [ ] Audit logging

**Day 14-15: Phase 2 Completion**
- [ ] All tests passing (50+)
- [ ] Full documentation
- [ ] Integration testing
- [ ] Preparation for Phase 3

---

## Technology Stack

### Backend (NestJS)
- File streaming with Node.js fs module
- Bcrypt for password verification
- PostgreSQL full-text search (tsvector)
- Archiver library for ZIP (to be added)

### Database
- PostgreSQL with GIN indexes for full-text search
- Range query support for partial downloads
- Soft deletes for audit trail

### Testing
- Jest for unit tests
- Supertest for API tests
- Mock file system for testing

---

## REST Endpoints to Build

### Folder Management
```
GET    /api/v1/drives/{driveId}/folders/{folderId}
       → Get folder details with breadcrumbs

GET    /api/v1/drives/{driveId}/folders/{folderId}/subfolders
       → List subfolders with pagination
       Query: ?limit=20&offset=0

PUT    /api/v1/drives/{driveId}/folders/{folderId}
       → Update folder name/password (future)

DELETE /api/v1/drives/{driveId}/folders/{folderId}
       → Delete folder recursively (future)
```

### File Management
```
GET    /api/v1/drives/{driveId}/folders/{folderId}/files
       → List files with filtering
       Query: ?limit=20&offset=0&sort=name_asc&mimeType=image/*

GET    /api/v1/drives/{driveId}/files/{fileId}/info
       → Get file metadata

GET    /api/v1/drives/{driveId}/files/{fileId}/download
       → Stream file content
       Headers: Range (optional)
       Body: { password: "..." } (optional)

POST   /api/v1/drives/{driveId}/files/download-zip
       → Download multiple files as ZIP
       Body: { fileIds: [...] }

GET    /api/v1/drives/{driveId}/search
       → Search files
       Query: ?query=term&mimeType=pdf&limit=100
```

---

## HTTP Status Codes

| Code | Usage |
|------|-------|
| 200 | Successful GET/POST |
| 206 | Partial Content (Range request) |
| 400 | Bad request (invalid range, etc.) |
| 403 | Forbidden (no permission, wrong password) |
| 404 | Not found (folder/file doesn't exist) |
| 413 | Payload too large (ZIP > 2GB) |

---

## Testing Strategy

### Folder Listing Tests (10+)
- [x] List subfolders with pagination
- [x] Permission verification
- [x] Breadcrumb generation
- [x] Empty folder handling
- [x] Nested folder hierarchy
- [x] Password-protected folders
- [x] Soft deleted folders excluded

### File Listing Tests (10+)
- [x] List files with pagination
- [x] Sorting (name, size, date)
- [x] MIME type filtering
- [x] Permission checks
- [x] Empty folder
- [x] Mixed file types

### File Download Tests (10+)
- [x] Stream file content
- [x] 1MB chunk streaming
- [x] Range requests (206)
- [x] Password verification
- [x] Content-Type headers
- [x] Large file handling (5GB+)
- [x] Audit logging

### ZIP Download Tests (5+)
- [x] Multiple files
- [x] 2GB limit enforcement
- [x] Permission filtering
- [x] Folder structure preservation

### Search Tests (8+)
- [x] Full-text search
- [x] MIME type filtering
- [x] Pagination
- [x] Special characters
- [x] Large result sets

---

## Key Implementation Notes

### Password Protection
- Stored as bcrypt hash
- Verified on download
- Can be per-file or per-folder
- Frontend prompts user if needed

### Range Requests
- Support HTTP Range header
- Return 206 Partial Content
- Enable resumable downloads
- Essential for large files

### Audit Logging
- Log every file access
- Track user, file, timestamp
- Use for security/compliance
- Separate audit_logs table (future)

### Full-Text Search
- PostgreSQL tsvector
- English language
- Match file names
- Exclude deleted files

### Performance
- Pagination default 20 items
- Maximum 100 items per request
- 1MB stream chunks
- Indexes on all query columns

---

## Success Criteria

✅ **Completion Checklist**:
- [ ] All 5 tasks (4.1-4.5) completed
- [ ] 50+ integration tests passing
- [ ] 100% SPECS.md compliance
- [ ] Zero security vulnerabilities
- [ ] Audit logging implemented
- [ ] Full documentation
- [ ] Performance validated
- [ ] Ready for Phase 3

---

## Dependencies

**Packages to Add** (if not already present):
```json
{
  "archiver": "^5.3.1",          // ZIP creation
  "mime-types": "^2.1.35",       // MIME type detection
  "sharp": "^0.33.0"             // Image processing (future)
}
```

---

## Next Steps

1. **Start Task 4.1**: Folder Listing
   - Read SPECS.md Module 6, Spec 6.1
   - Write failing tests first
   - Implement listFolders()
   - Create REST endpoint
   - Tests passing

2. **Continue Task 4.2**: File Listing
   - Similar TDD workflow
   - Build on folder logic

3. **Complete Tasks 4.3-4.5**: Downloads & Search
   - Streaming implementation
   - ZIP archive creation
   - Full-text search

---

## References

- **SPECS.md**: Module 6 - File Access Service (Specs 6.1-6.5)
- **DEVELOPMENT.md**: TDD workflow
- **Database Schema**: Migrations 006, 007
- **Service Implementation**: file-access.service.ts

---

## Summary

**Phase 2 Foundation is Ready!**

- ✅ Database schema complete (folders, files tables)
- ✅ Types and DTOs defined
- ✅ Service skeleton with all methods
- ✅ Comprehensive documentation
- ✅ Ready for TDD implementation

**Next**: Start Week 4 with Task 4.1 (Folder Listing)

---

**Phase**: 2 - Storage Access  
**Week**: 4 (of 6)  
**Status**: Ready to Begin  
**Target**: 50+ integration tests, 100% SPECS compliance

Good luck! 🚀
