# Phase 2 Implementation Plan: Storage Access Module

**Status**: 🟢 **READY TO BEGIN**  
**Date**: 2026-09-07  
**Duration**: Weeks 4-6 (estimated 15 days)  
**Phase**: Phase 2 - Storage Access  
**Target**: 50+ integration tests, 100% SPECS compliance

---

## 📋 Phase 2 Overview

**Goals**:
- Implement file and folder access services
- Build REST endpoints for browsing and downloading files
- Support password protection
- Add search functionality
- Enable batch downloads (ZIP)
- Implement audit logging

**Foundation Status**: ✅ COMPLETE
- Database migrations: 2 tables (folders, files) - DONE
- Types & DTOs: All defined in storage.types.ts - DONE
- Service skeleton: file-access.service.ts with all method signatures - DONE
- Error classes: All custom error types defined - DONE

---

## 🎯 Implementation Roadmap

### Phase 2 Tasks (5 Major Tasks)

#### Task 4.1: Folder Listing & Hierarchy ✅ Foundation Ready
**Scope**: 1-2 days  
**Status**: Foundation complete, ready for TDD

**What to Build**:
1. **Database Operations**:
   - Query folders table with pagination
   - Count total subfolders
   - Build breadcrumb paths (traverse parent_folder_id)
   
2. **Service Logic** (in `file-access.service.ts`):
   - [ ] Implement `listFolders()` - List subfolders with pagination
   - [ ] Add breadcrumb generation logic
   - [ ] Implement pagination (20 per page default)
   - [ ] Verify READ permission
   - [ ] Handle password-protected folder status
   - [ ] Filter out soft-deleted folders

3. **Integration Tests** (10+ tests):
   - List subfolders with pagination
   - Permission verification (READ check)
   - Folder hierarchy with parent references
   - Password-protected status display
   - Empty folder handling
   - Soft delete handling
   - Breadcrumb correctness

4. **REST Endpoints** (1 endpoint):
   ```
   GET /api/v1/drives/{driveId}/folders/{folderId}/subfolders
       Query: ?limit=20&offset=0
       Response: { folders: [...], total, hasMore }
   ```

**Spec Reference**: SPECS.md → Module 6 → Spec 6.1

---

#### Task 4.2: File Listing & Filtering ✅ Foundation Ready
**Scope**: 1-2 days  
**Status**: Foundation complete, ready for TDD

**What to Build**:
1. **Database Operations**:
   - Query files table with pagination
   - Filter by MIME type (wildcard matching)
   - Apply sorting (name, size, modified date)
   - Count total files

2. **Service Logic** (in `file-access.service.ts`):
   - [ ] Implement `listFiles()` - List files with pagination
   - [ ] Add sorting support (name_asc, name_desc, size_asc, size_desc, modified_asc, modified_desc)
   - [ ] Add MIME type filtering (e.g., "image/*", "video/*")
   - [ ] Verify READ permission
   - [ ] Show password-protected status
   - [ ] Filter out soft-deleted files

3. **Integration Tests** (10+ tests):
   - List files with pagination
   - Sorting by name (asc/desc)
   - Sorting by size (asc/desc)
   - Sorting by modified date (asc/desc)
   - MIME type filtering (image/*, video/*, etc.)
   - Permission verification
   - Empty folder handling
   - Pagination edge cases

4. **REST Endpoints** (1 endpoint):
   ```
   GET /api/v1/drives/{driveId}/folders/{folderId}/files
       Query: ?limit=20&offset=0&sort=name_asc&mimeType=image/*
       Response: { files: [...], total, hasMore }
   ```

**Spec Reference**: SPECS.md → Module 6 → Spec 6.2

---

#### Task 4.3: File Download & Streaming ✅ Foundation Ready
**Scope**: 2-3 days  
**Status**: Skeleton present, needs implementation

**What to Build**:
1. **File Streaming**:
   - Stream files in 1MB chunks (CHUNK_SIZE = 1MB)
   - Support HTTP Range requests (206 Partial Content)
   - Enable resumable downloads

2. **Service Logic** (in `file-access.service.ts`):
   - [ ] Complete `downloadFile()` implementation
   - [ ] Implement range request parsing (bytes=0-1048575)
   - [ ] Implement password verification for protected files
   - [ ] Add content-type headers
   - [ ] Implement audit logging
   - [ ] Proper error handling

3. **Integration Tests** (10+ tests):
   - Stream file content successfully
   - 1MB chunk streaming verification
   - Range requests (206 status code)
   - Password verification for protected files
   - Correct password allows download
   - Wrong password rejected
   - Content-Type header correctness
   - Large file handling (5GB+)
   - Audit logging on access
   - Permission checks

4. **REST Endpoints** (1 endpoint):
   ```
   GET /api/v1/drives/{driveId}/files/{fileId}/download
       Headers: Range (optional), Authorization
       Body: { password: "..." } (optional)
       Response: Stream with 206 or 200 status
   ```

**Spec Reference**: SPECS.md → Module 6 → Spec 6.3

---

#### Task 4.4: Batch ZIP Downloads ✅ Foundation Ready
**Scope**: 1 day  
**Status**: Mock implementation present, needs real archiver

**What to Build**:
1. **ZIP Archive Creation**:
   - Stream ZIP without temp files on disk
   - Add archiver library (`npm install archiver`)
   - Preserve folder structure in archive
   - Enforce 2GB size limit

2. **Service Logic** (in `file-access.service.ts`):
   - [ ] Complete `downloadZip()` implementation
   - [ ] Use archiver library for streaming ZIP
   - [ ] Check file accessibility for each file
   - [ ] Enforce 2GB total size limit
   - [ ] Handle permission filtering

3. **Integration Tests** (5+ tests):
   - Create ZIP from multiple files
   - 2GB limit enforcement
   - Permission filtering (skip inaccessible files)
   - Folder structure preservation
   - Empty file list handling

4. **REST Endpoints** (1 endpoint):
   ```
   POST /api/v1/drives/{driveId}/files/download-zip
       Body: { fileIds: ["id1", "id2", ...] }
       Response: ZIP stream with 200 status
   ```

**Spec Reference**: SPECS.md → Module 6 → Spec 6.4

---

#### Task 4.5: Full-Text Search ✅ Foundation Ready
**Scope**: 1 day  
**Status**: PostgreSQL query skeleton present

**What to Build**:
1. **Search Implementation**:
   - Full-text search on file names (PostgreSQL tsvector)
   - Filter by MIME type
   - Permission-aware results
   - Pagination support

2. **Service Logic** (in `file-access.service.ts`):
   - [ ] Complete `search()` implementation
   - [ ] Use PostgreSQL tsvector for full-text search
   - [ ] Add MIME type filtering
   - [ ] Add pagination
   - [ ] Filter results to accessible files only

3. **Integration Tests** (8+ tests):
   - Full-text search by filename
   - MIME type filtering
   - Pagination of results
   - Special character handling
   - Large result set handling
   - Permission-aware filtering
   - Empty search results

4. **REST Endpoints** (1 endpoint):
   ```
   GET /api/v1/drives/{driveId}/search
       Query: ?query=term&mimeType=pdf&limit=100&offset=0
       Response: { results: [...], total, hasMore }
   ```

**Spec Reference**: SPECS.md → Module 6 → Spec 6.5

---

## 📅 Implementation Schedule

### Week 4 (Days 1-5)

**Day 1-2: Task 4.1 - Folder Listing**
- [ ] Read SPECS.md Module 6, Spec 6.1
- [ ] Write failing integration tests (TDD)
- [ ] Implement folder listing logic
- [ ] Add breadcrumb functionality
- [ ] Create REST endpoint GET /api/v1/drives/{driveId}/folders/{folderId}/subfolders
- [ ] Tests passing ✓

**Day 3-4: Task 4.2 - File Listing**
- [ ] Read SPECS.md Module 6, Spec 6.2
- [ ] Write failing integration tests (TDD)
- [ ] Implement file listing with sorting
- [ ] Add MIME type filtering
- [ ] Create REST endpoint GET /api/v1/drives/{driveId}/folders/{folderId}/files
- [ ] Tests passing ✓

**Day 5: Integration & Review**
- [ ] Both endpoints working together
- [ ] Comprehensive testing
- [ ] Code review
- [ ] Documentation updates
- [ ] Commit: `feat(storage): implement folder and file listing (TDD: Module 6)`

### Week 5 (Days 6-10)

**Day 6-7: Task 4.3 - File Streaming**
- [ ] Read SPECS.md Module 6, Spec 6.3
- [ ] Write failing integration tests (TDD)
- [ ] Implement file streaming (1MB chunks)
- [ ] Add Range request support
- [ ] Implement password verification
- [ ] Create REST endpoint GET /api/v1/drives/{driveId}/files/{fileId}/download
- [ ] Tests passing ✓

**Day 8-9: Task 4.4 & 4.5 - ZIP & Search**
- [ ] Install archiver library: `npm install archiver`
- [ ] Implement ZIP download (Task 4.4)
- [ ] Create REST endpoint POST /api/v1/drives/{driveId}/files/download-zip
- [ ] Implement full-text search (Task 4.5)
- [ ] Create REST endpoint GET /api/v1/drives/{driveId}/search
- [ ] Tests passing ✓

**Day 10: Testing & Optimization**
- [ ] Load testing
- [ ] Performance optimization
- [ ] Documentation
- [ ] Commit: `feat(storage): implement downloads and search (TDD: Module 6)`

### Week 6 (Days 11-15)

**Day 11-13: Refinement & Bug Fixes**
- [ ] Bug fixes from testing
- [ ] Edge case handling
- [ ] Error handling verification
- [ ] Audit logging implementation
- [ ] Security review

**Day 14-15: Phase 2 Completion**
- [ ] All 50+ integration tests passing ✓
- [ ] 100% SPECS.md compliance verification
- [ ] Full documentation updated
- [ ] Code quality review
- [ ] Final commit: `docs: Phase 2 completion report`

---

## 🛠️ Technology Stack

### Backend (NestJS)
- File streaming with Node.js fs module
- Bcrypt for password verification
- PostgreSQL full-text search (tsvector)
- Archiver library for ZIP (to add)

### Database
- PostgreSQL with GIN indexes for full-text search
- Range query support for partial downloads
- Soft deletes for audit trail

### Testing
- Jest for unit tests
- Supertest for API tests
- Mock file system for testing

---

## 📦 Dependencies to Add

```bash
npm install --save archiver mime-types
npm install --save-dev @types/archiver
```

---

## 🗂️ File Structure

```
backend/
├── src/
│   ├── modules/
│   │   └── storage/
│   │       ├── storage.module.ts          (create - NestJS module)
│   │       ├── storage.controller.ts      (create - REST endpoints)
│   │       ├── file-access.service.ts     (exists - TDD implementation)
│   │       └── storage.types.ts           (exists - all types)
│   └── app.module.ts                      (update - import StorageModule)
│
├── tests/
│   └── integration/
│       ├── file-access.spec.ts            (create - 50+ tests)
│       └── storage.controller.spec.ts     (optional - endpoint tests)
│
└── migrations/
    ├── 006_create_folders_table.sql       (exists)
    └── 007_create_files_table.sql         (exists)
```

---

## 📝 TDD Workflow

For each task, follow this cycle:

1. **RED**: Write failing integration tests based on SPECS.md
2. **GREEN**: Implement code to pass all tests
3. **REFACTOR**: Improve code quality while keeping tests green
4. **COMMIT**: Clean git commit with clear message

### Example Git Workflow
```bash
# Start task 4.1
git checkout -b feat/storage-folder-listing

# Write tests (red phase)
# Tests fail

# Implement code (green phase)
npm run test:integration  # Tests pass

# Refactor if needed
npm run test:integration  # Still passing

# Commit
git add .
git commit -m "feat(storage): implement folder listing with TDD (SPECS: Module 6, Spec 6.1)"

# Push for review
git push origin feat/storage-folder-listing
```

---

## ✅ Success Criteria

### Code Quality
- [ ] 50+ integration tests all passing
- [ ] 90%+ test coverage
- [ ] 100% TypeScript strict mode
- [ ] No security vulnerabilities
- [ ] Clean code with no TODOs

### SPECS Compliance
- [ ] Task 4.1: All Spec 6.1 tests passing
- [ ] Task 4.2: All Spec 6.2 tests passing
- [ ] Task 4.3: All Spec 6.3 tests passing
- [ ] Task 4.4: All Spec 6.4 tests passing
- [ ] Task 4.5: All Spec 6.5 tests passing

### REST Endpoints
- [ ] 5 endpoints implemented and tested
- [ ] Proper status codes (200, 206, 403, 404, 413)
- [ ] Error handling complete
- [ ] Audit logging implemented

### Documentation
- [ ] All method docstrings updated
- [ ] REST API documentation updated
- [ ] Integration test documentation
- [ ] Phase 2 completion report

---

## 🔍 Key Implementation Details

### Folder Listing
```typescript
// Query: List subfolders with pagination
async listFolders(userId: string, folderId: string) {
  // 1. Verify folder exists and user has READ permission
  // 2. Count total subfolders
  // 3. Get paginated subfolders
  // 4. Build breadcrumbs for each folder
  // 5. Return response with pagination metadata
}
```

### File Listing
```typescript
// Query: List files with filtering and sorting
async listFiles(userId: string, folderId: string) {
  // 1. Verify folder exists and user has READ permission
  // 2. Build query with optional MIME type filter
  // 3. Apply sorting
  // 4. Get paginated results
  // 5. Return response with pagination metadata
}
```

### File Streaming
```typescript
// Stream: Download file with Range support
async downloadFile(userId: string, fileId: string, password?: string, range?: Range) {
  // 1. Get file metadata
  // 2. Verify permission
  // 3. Check password if protected
  // 4. Parse Range header if present
  // 5. Create file stream with 1MB chunks
  // 6. Log access for audit
  // 7. Return stream with proper headers
}
```

### ZIP Download
```typescript
// Stream: Create ZIP on-the-fly
async downloadZip(userId: string, fileIds: string[]) {
  // 1. Verify all files exist and user has access
  // 2. Check total size doesn't exceed 2GB
  // 3. Create archiver stream
  // 4. Add each accessible file to archive
  // 5. Finalize and stream response
}
```

### Search
```typescript
// Query: Full-text search with pagination
async search(userId: string, driveId: string, request: SearchRequest) {
  // 1. Verify user has access to drive
  // 2. Build full-text search query (tsvector)
  // 3. Add MIME type filter if provided
  // 4. Get count and paginated results
  // 5. Return response with pagination metadata
}
```

---

## 🚀 Before You Start

### Prerequisites
- [ ] Phase 1 code is in place and working
- [ ] Database migrations 001-007 applied
- [ ] All Phase 1 tests passing
- [ ] SPECS.md Module 6 read and understood
- [ ] DEVELOPMENT.md coding standards understood

### Setup
```bash
# Install new dependencies
npm install --save archiver mime-types
npm install --save-dev @types/archiver

# Create storage module files
touch backend/src/modules/storage/storage.module.ts
touch backend/src/modules/storage/storage.controller.ts
touch backend/tests/integration/file-access.spec.ts

# Verify setup
npm run type-check
```

---

## 📚 Reference Materials

| Document | Purpose |
|----------|---------|
| [SPECS.md](./.claude/SPECS.md) | TDD test specifications (Module 6) |
| [DEVELOPMENT.md](./.claude/DEVELOPMENT.md) | Coding standards & conventions |
| [ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System design details |
| [DATABASE.md](./docs/DATABASE.md) | Schema and queries |
| [file-access.service.ts](./backend/src/modules/storage/file-access.service.ts) | Service skeleton |
| [storage.types.ts](./backend/src/modules/storage/storage.types.ts) | All types & DTOs |

---

## 💡 Tips for Success

1. **Start with Task 4.1**: Folder listing is the foundation for other features
2. **TDD is mandatory**: Write failing tests first, then implement
3. **Reference SPECS.md**: Test specifications are the source of truth
4. **Test as you go**: Run `npm run test:integration` frequently
5. **Commit often**: Small commits are easier to review
6. **Document as you go**: Update docstrings while implementing
7. **Handle edge cases**: Empty folders, permissions, soft deletes
8. **Security first**: Validate inputs, check permissions, hash passwords

---

## 🎯 Phase 2 Success Metrics

| Metric | Target | Tracking |
|--------|--------|----------|
| Integration Tests | 50+ | Test counter |
| Test Pass Rate | 100% | Jest output |
| Test Coverage | 90%+ | Coverage report |
| SPECS Compliance | 100% | Spec checklist |
| Endpoints | 5 | Endpoint list |
| Code Quality | 0 linting errors | ESLint |
| Security | 0 vulnerabilities | OWASP review |
| Documentation | Complete | Doc checklist |

---

## 📞 Quick Reference

**When implementing**:
- 📖 Always read SPECS.md for the spec you're implementing
- 🧪 Write failing tests first (TDD)
- ✅ Make tests pass with minimal code
- 🔧 Refactor while keeping tests green
- 💾 Commit with clear message referencing SPECS
- 📝 Update documentation as you go

**Key files to modify**:
- `backend/src/modules/storage/file-access.service.ts` - Main implementation
- `backend/tests/integration/file-access.spec.ts` - Tests (create new)
- `backend/src/modules/storage/storage.controller.ts` - REST endpoints (create new)
- `backend/src/modules/storage/storage.module.ts` - NestJS module (create new)

---

## 📊 Progress Tracking

Track progress in this format:

```markdown
### Week 4 Progress
- [ ] Day 1-2: Task 4.1 folder listing - 40% complete
- [ ] Day 3-4: Task 4.2 file listing - 0% complete
- [ ] Day 5: Integration & review - 0% complete

### Week 5 Progress
- [ ] Day 6-7: Task 4.3 file streaming - 0% complete
- [ ] Day 8-9: Task 4.4 & 4.5 ZIP & search - 0% complete
- [ ] Day 10: Testing & optimization - 0% complete
```

---

## Summary

**Phase 2 is READY TO BEGIN!**

- ✅ Database schema complete (folders, files tables)
- ✅ Types and DTOs defined
- ✅ Service skeleton with all methods
- ✅ Comprehensive documentation
- ✅ Clear implementation roadmap

**Next Step**: Start Task 4.1 - Folder Listing

---

**Phase**: 2 - Storage Access  
**Week**: 4 (of 6)  
**Status**: 🟢 Ready to Begin  
**Target**: 50+ integration tests, 100% SPECS compliance

Good luck! 🚀
