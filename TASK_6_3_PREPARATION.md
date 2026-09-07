# Task 6.3: FileBrowserScreen - Preparation & Specification

**Module**: 8 - Frontend Components & Screens  
**Task**: 6.3 - FileBrowserScreen  
**Spec**: 8.3 (from SPECS.md)  
**Status**: Ready to start (RED phase next)  
**Estimated Time**: 3-4 hours  
**Estimated Tests**: 8-10  
**Estimated LOC**: 500-600

---

## 📋 Spec 8.3: FileBrowserScreen (Complete Requirements)

### Test Cases (from SPECS.md)

```typescript
describe('FileBrowserScreen', () => {
  it('should load drives on mount', () => {
    // GIVEN: device ID
    // WHEN: screen mounts
    // THEN: fetch /api/v1/devices/{id}/drives, display list
  });

  it('should fetch subfolders when folder tapped', () => {
    // GIVEN: folder displayed
    // WHEN: user taps
    // THEN: fetch /api/v1/folders/{id}/folders, update UI
  });

  it('should show breadcrumb navigation', () => {
    // GIVEN: at /drive/folder1/subfolder2
    // WHEN: rendered
    // THEN: show breadcrumb "Drive > Folder1 > Subfolder2"
    //       allow clicking to navigate back
  });

  it('should stream file download with progress', () => {
    // GIVEN: large file (500MB)
    // WHEN: user taps download
    // THEN: show progress bar updating every 100ms
  });

  it('should prompt for password if file protected', () => {
    // GIVEN: password-protected file
    // WHEN: download tapped
    // THEN: show modal for password entry
  });

  it('should receive real-time file updates', () => {
    // GIVEN: WebSocket subscribed to device:changes
    // WHEN: file created on device
    // THEN: UI updates (no manual refresh needed)
  });

  it('should show device offline status', () => {
    // GIVEN: device offline
    // WHEN: subscribed to device:status
    // THEN: show "Device Offline" banner
  });
});
```

---

## 🏗️ Architecture & Design

### Data Types

```typescript
interface Drive {
  id: string;
  name: string;           // e.g., "C:", "D:"
  size: number;           // bytes
  freeSpace: number;      // bytes
}

interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;      // ISO-8601
  modifiedAt: string;
  isProtected: boolean;
}

interface File {
  id: string;
  name: string;
  size: number;           // bytes
  mimeType: string;       // e.g., "application/pdf"
  modifiedAt: string;     // ISO-8601
  isProtected: boolean;
  parentId: string;       // folder ID
}

interface BreadcrumbItem {
  id: string;
  name: string;
  level: number;
}

interface DownloadProgress {
  fileId: string;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;        // 0-100
  speed: number;          // bytes/sec
  eta: number;            // seconds remaining
}
```

### Component Structure

```
FileBrowserScreen (main)
├── Header
│   ├── Device name + status indicator
│   └── Refresh button
├── BreadcrumbNavigation
│   └── Drive > Folder > Subfolder (clickable)
├── ContentArea
│   ├── If loading: ActivityIndicator
│   ├── If error: Error message + retry
│   ├── If empty: "No files" message
│   └── If content: FlatList of items
│       ├── FileListItem (for files)
│       │   ├── File icon
│       │   ├── File name
│       │   ├── File size
│       │   ├── Last modified date
│       │   └── Download/... buttons
│       └── FolderItem (for folders)
│           ├── Folder icon
│           ├── Folder name
│           ├── Item count
│           └── Tap to navigate
└── Modals
    ├── PasswordPrompt (for protected files)
    ├── DownloadProgress (while downloading)
    └── DownloadComplete (after successful download)
```

---

## 📱 UI/UX Flow

### Initial Load
1. Screen mounts with deviceId from navigation params
2. Fetch /api/v1/devices/{id}/drives
3. Display drives list
4. Subscribe to WebSocket device:changes
5. Subscribe to WebSocket device:status

### Folder Navigation
1. User taps folder
2. Fetch /api/v1/folders/{id}/folders
3. Update breadcrumb
4. Update FlatList with new items
5. Scroll to top of list

### File Download
1. User taps file's download button
2. If protected: show password modal
3. Verify password: POST /api/v1/files/{id}/verify-password
4. Start download: GET /api/v1/files/{id}/download
5. Track progress (every 100ms update)
6. Save file or stream (platform-specific)
7. Show completion message

### Real-time Updates
1. WebSocket receives device:changes event
2. Parse file/folder changes (created, modified, deleted)
3. Update local state
4. FlatList re-renders
5. Maintain current position if possible

---

## 🔗 Backend API Integration

### Endpoints to Use

#### GET /api/v1/devices/{id}/drives
Response:
```json
{
  "drives": [
    {
      "id": "drive-c",
      "name": "C:",
      "size": 500000000000,
      "freeSpace": 250000000000
    }
  ]
}
```

#### GET /api/v1/folders/{id}/folders
Response:
```json
{
  "folders": [
    {
      "id": "folder-1",
      "name": "Documents",
      "parentId": "drive-c",
      "createdAt": "2026-01-15T10:30:00Z",
      "modifiedAt": "2026-09-07T14:20:00Z",
      "isProtected": false
    }
  ],
  "files": [
    {
      "id": "file-1",
      "name": "document.pdf",
      "size": 2500000,
      "mimeType": "application/pdf",
      "modifiedAt": "2026-09-07T14:20:00Z",
      "isProtected": true,
      "parentId": "folder-1"
    }
  ]
}
```

#### POST /api/v1/files/{id}/verify-password
Request:
```json
{
  "password": "user-entered-password"
}
```

Response:
```json
{
  "verified": true,
  "token": "verification-token-for-download"
}
```

#### GET /api/v1/files/{id}/download
Query Params:
- `token`: verification token (if protected)
- `range`: HTTP range header (for resume)

Response:
- Binary file stream
- Headers: `Content-Length`, `Content-Type`, `Content-Disposition`
- Support for range requests (206 Partial Content)

#### WebSocket: device:changes
Events:
```json
{
  "type": "file:created|file:modified|file:deleted|folder:created|folder:deleted",
  "data": {
    "id": "file-1",
    "name": "newfile.txt",
    "parentId": "folder-1",
    ...
  }
}
```

---

## 🛠️ Implementation Checklist

### Phase 1: RED - Write Tests
- [ ] Create `frontend/__tests__/screens/FileBrowserScreen.spec.tsx`
- [ ] Write 8-10 failing tests covering Spec 8.3
- [ ] Mock FileBrowserScreen, FileService, WebSocket
- [ ] Test cases:
  - Load drives on mount
  - Navigate into folders
  - Breadcrumb navigation
  - File download with progress
  - Password-protected files
  - Real-time updates
  - Device offline status
  - Error handling
  - Empty state

### Phase 2: GREEN - Implement
- [ ] Create `frontend/src/screens/FileBrowserScreen.tsx` (200-250 LOC)
  - State management (currentFolder, breadcrumb, files, drives, etc)
  - useEffect for loading drives
  - useFocusEffect for WebSocket subscriptions
  - Navigation handlers
  - File/folder actions

- [ ] Create `frontend/src/services/file.service.ts` (80-100 LOC)
  - getDrives(deviceId)
  - getFolders(folderId)
  - getFiles(folderId)
  - downloadFile(fileId, password?)
  - verifyPassword(fileId, password)

- [ ] Create `frontend/src/components/FileListItem.tsx` (80-100 LOC)
  - Display file with icon
  - File size in human-readable format
  - Last modified date
  - Download button
  - More options menu

- [ ] Create `frontend/src/components/FolderItem.tsx` (60-80 LOC)
  - Folder icon
  - Folder name
  - Item count ("4 items")
  - Tap handler

- [ ] Create `frontend/src/components/BreadcrumbNav.tsx` (60-80 LOC)
  - Display navigation path
  - Clickable items to navigate back
  - "Home" as root
  - Responsive design

- [ ] Create `frontend/src/components/DownloadProgress.tsx` (100-120 LOC)
  - Progress bar (0-100%)
  - Download speed
  - Estimated time remaining
  - Cancel button
  - File name and size

- [ ] Create `frontend/src/components/PasswordModal.tsx` (80-100 LOC)
  - Modal overlay
  - Password input field
  - "Verify" and "Cancel" buttons
  - Error message display

- [ ] Create `frontend/src/utils/format.ts` (50-70 LOC)
  - formatFileSize(bytes) → "2.5 MB", "1.2 GB"
  - formatDate(isoString) → "Sep 7, 2:30 PM"
  - formatSpeed(bytesPerSec) → "5.2 MB/s"
  - formatETA(seconds) → "2m 30s"
  - getFileIcon(mimeType) → icon component

### Phase 3: REFACTOR - Code Quality
- [ ] Review component structure
- [ ] Extract reusable utilities
- [ ] Optimize re-renders
- [ ] Improve error messages
- [ ] Verify TypeScript strict mode
- [ ] Clean up any console.logs

### Phase 4: COMMIT - Git
- [ ] Stage all files
- [ ] Create comprehensive commit message
- [ ] Reference Spec 8.3
- [ ] List all components and test count
- [ ] Mention integration with backend

---

## 📐 Estimated Component Breakdown

| Component | LOC | Purpose |
|-----------|-----|---------|
| FileBrowserScreen | 250 | Main screen, navigation, state |
| FileService | 100 | API integration |
| FileListItem | 100 | File list row |
| FolderItem | 80 | Folder list row |
| BreadcrumbNav | 80 | Navigation path |
| DownloadProgress | 120 | Progress tracking |
| PasswordModal | 100 | Password prompt |
| format.ts | 70 | Formatting utilities |
| Tests | 300+ | 8-10 test cases |
| **TOTAL** | **~1,200** | **All components** |

---

## 🎯 Success Criteria

✅ All 8-10 tests written and passing  
✅ All Spec 8.3 requirements implemented  
✅ File browsing works (drives, folders, files)  
✅ Breadcrumb navigation functional  
✅ Download with progress bar working  
✅ Password-protected files handled  
✅ Real-time updates via WebSocket  
✅ Device offline state shown  
✅ Error handling for all failure scenarios  
✅ Code coverage > 80%  

---

## 🚀 Session Preparation

### Before Starting
- [ ] Review this document thoroughly
- [ ] Read SPECS.md Spec 8.3 section
- [ ] Check backend API docs in INSTALLATION_AND_SETUP.md
- [ ] Review existing patterns from Task 6.1 & 6.2
- [ ] Verify backend is running and APIs responding

### First Steps (RED Phase)
1. Create test file with all test cases
2. Run tests - all should fail (RED phase)
3. Commit test file with message "test(frontend): add FileBrowserScreen tests (Spec 8.3)"

### Then (GREEN Phase)
1. Implement FileBrowserScreen main component
2. Create all supporting components
3. Implement FileService
4. Run tests - all should pass (GREEN phase)
5. Commit components with message "feat(frontend): implement FileBrowserScreen (Task 6.3, Spec 8.3)"

### Finally (REFACTOR Phase)
1. Review code quality
2. Optimize performance
3. Improve error messages
4. Final commit if changes

---

## 💡 Tips from Task 6.1 & 6.2

1. **Test Structure**: Follow GIVEN-WHEN-THEN pattern
2. **Component Design**: Keep components focused, single responsibility
3. **Error Handling**: Show user-friendly messages
4. **Loading States**: Always provide feedback
5. **Accessibility**: Ensure large touch targets (>44px)
6. **Types**: Use TypeScript interfaces for all data
7. **Mocking**: Mock all external services in tests
8. **Performance**: Use FlatList for long lists, useCallback for callbacks
9. **Navigation**: Pass params cleanly through navigation props
10. **Git**: Commit with full description, reference SPECS

---

## 📞 Quick Links

- **SPECS.md**: [.claude/SPECS.md](.claude/SPECS.md#spec-83-filebrowserscreen) (Spec 8.3)
- **LoginScreen Pattern**: [frontend/src/screens/LoginScreen.tsx](frontend/src/screens/LoginScreen.tsx)
- **DeviceListScreen Pattern**: [frontend/src/screens/DeviceListScreen.tsx](frontend/src/screens/DeviceListScreen.tsx)
- **DeviceService Pattern**: [frontend/src/services/device.service.ts](frontend/src/services/device.service.ts)
- **WebSocketService**: [frontend/src/services/websocket.service.ts](frontend/src/services/websocket.service.ts)

---

## 🎬 Ready to Start!

All prerequisites complete:
- ✅ Backend APIs verified
- ✅ WebSocket infrastructure ready
- ✅ TDD pattern proven
- ✅ Component patterns established
- ✅ Testing framework configured
- ✅ Types defined

**Next Session**: Start Task 6.3 with RED phase (write tests)

Let's build the File Browser! 🚀
