# Session 16: Next Steps - Task 6.2 DeviceListScreen 📋

**Previous Session**: Session 15 - Phase 4 Kickoff  
**Current Session**: Session 16 (Next)  
**Status**: Task 6.1 (LoginScreen) ✅ COMPLETE & COMMITTED  
**Next Task**: Task 6.2 (DeviceListScreen) - Spec 8.2

---

## 🎯 What's Ready

### ✅ Completed in Session 15
1. **Frontend project structure** created
2. **Task 6.1: LoginScreen** implemented and committed
   - 8 integration tests (Spec 8.1)
   - 475 lines of code
   - Git commit: `6fef177`
3. **AuthService** fully functional
4. **Jest & testing infrastructure** configured
5. **TypeScript & navigation** setup complete

### ✅ Backend Status
- 294+ tests passing
- All API endpoints ready
- WebSocket support active
- Database schema finalized

---

## 🚀 Quick Start for Session 16

### Step 1: Install Dependencies
```bash
cd frontend
npm install
```

### Step 2: Verify Tests Pass
```bash
npm test -- LoginScreen.spec.tsx
# Expected: 8/8 tests passing ✅
```

### Step 3: Review Code
- [frontend/src/screens/LoginScreen.tsx](../frontend/src/screens/LoginScreen.tsx) (145 LOC)
- [frontend/__tests__/screens/LoginScreen.spec.tsx](../frontend/__tests__/screens/LoginScreen.spec.tsx) (180 LOC)

---

## 📋 Task 6.2: DeviceListScreen (Spec 8.2)

### Requirements (from SPECS.md)
```typescript
describe('DeviceListScreen', () => {
  it('should load and display devices on mount', () => {
    // GIVEN: user with 3 devices
    // WHEN: screen loads
    // THEN: fetch /api/v1/devices, display in list
  });

  it('should show device online/offline status', () => {
    // GIVEN: device with lastSeenAt < 5 min ago
    // WHEN: rendered
    // THEN: show green "Online" indicator
  });

  it('should navigate to FileBrowser on device tap', () => {
    // GIVEN: device in list
    // WHEN: user taps device
    // THEN: navigate('FileBrowser', { deviceId })
  });

  it('should allow adding new device (registration)', () => {
    // GIVEN: "+" button in header
    // WHEN: user taps
    // THEN: navigate to registration flow, show QR code
  });
});
```

### API Endpoints Needed (Already in Backend ✅)
```
GET /api/v1/devices
Response: [
  {
    id: string,
    name: string,
    status: 'online' | 'offline',
    lastSeenAt: ISO-8601 timestamp,
    drives: Drive[]
  }
]

WebSocket: /device/{id}/status
Event: { deviceId, status, lastSeenAt }
```

---

## 📅 Session 16 Workflow

### Phase 1: Setup (5 min)
- [ ] cd frontend && npm install
- [ ] npm test -- LoginScreen.spec.tsx (verify passing)
- [ ] Review [SESSION_15_PHASE_4_KICKOFF.md](SESSION_15_PHASE_4_KICKOFF.md)

### Phase 2: RED (Write Tests) (30-40 min)
Create `frontend/__tests__/screens/DeviceListScreen.spec.tsx`:
1. Load devices on mount test
2. Online/offline status test
3. Navigation on device tap test
4. Add new device button test
5. Real-time status update test
6. Error handling test
7. Loading state test
8. Empty devices list test

### Phase 3: GREEN (Implement Component) (45-60 min)
Create `frontend/src/screens/DeviceListScreen.tsx`:
1. Fetch devices on mount (useEffect)
2. Display in FlatList
3. Show online/offline indicator
4. Tap to navigate to FileBrowser
5. Add device button → registration flow
6. WebSocket subscription for real-time updates
7. Error handling & loading states
8. Pull-to-refresh

### Phase 4: REFACTOR (20-30 min)
- Extract DeviceCard component
- Improve code readability
- Keep tests green
- Performance optimization

### Phase 5: COMMIT (10 min)
```bash
git add frontend/__tests__/screens/DeviceListScreen.spec.tsx
git add frontend/src/screens/DeviceListScreen.tsx
git add frontend/src/components/DeviceCard.tsx
git commit -m "feat(frontend): implement DeviceListScreen component (Task 6.2, Spec 8.2)"
```

---

## 🛠️ Implementation Tips

### 1. Service Layer Pattern
Create `frontend/src/services/device.service.ts`:
```typescript
export class DeviceService {
  async getDevices(): Promise<Device[]>
  async getDevice(id: string): Promise<Device>
  async registerDevice(name: string): Promise<Device>
}
```

### 2. Component Structure
```typescript
interface Device {
  id: string;
  name: string;
  status: 'online' | 'offline';
  lastSeenAt: string;  // ISO-8601
  drives: Drive[];
}

// Calculate status: if (Date.now() - lastSeenAt < 5 * 60 * 1000) → 'online'
```

### 3. WebSocket Integration
```typescript
// Subscribe to device status changes
websocketService.subscribe(
  `/device/${deviceId}/status`,
  (event) => {
    // Update device status in real-time
    setDevices(prev => prev.map(d => 
      d.id === event.deviceId ? { ...d, ...event } : d
    ));
  }
);
```

### 4. Error Handling
- 401: Logout and navigate to Login
- Network error: Show retry banner
- Empty list: Show "No devices" message

---

## 📊 Expected Metrics

| Metric | Target |
|--------|--------|
| Tests | 6-8 integration tests |
| Production Code | 200-300 LOC |
| Test Code | 150-200 LOC |
| Components | 2 (DeviceListScreen + DeviceCard) |
| Services | 1 (DeviceService) |
| Time Estimate | 2-3 hours |

---

## 🔗 Reference Files

- **Spec**: [.claude/SPECS.md](.claude/SPECS.md#spec-82-devicelistscreen) (line 1222)
- **Session 15 Details**: [SESSION_15_PHASE_4_KICKOFF.md](SESSION_15_PHASE_4_KICKOFF.md)
- **Memory**: [memory/phase_4_progress.md](memory/phase_4_progress.md)
- **LoginScreen Reference**: [frontend/src/screens/LoginScreen.tsx](frontend/src/screens/LoginScreen.tsx)

---

## ✅ Success Criteria for Task 6.2

✅ All 6-8 tests written and passing  
✅ Device list loads on mount  
✅ Online/offline status calculated correctly  
✅ Tap device → navigate to FileBrowser  
✅ Real-time updates via WebSocket  
✅ Pull-to-refresh working  
✅ Error messages user-friendly  
✅ Code coverage > 80%

---

## 🎯 Phase 4 Progress After Session 16

| Task | Tests | LOC | Status |
|------|-------|-----|--------|
| 6.1: LoginScreen | 8 | 475 | ✅ COMPLETE |
| 6.2: DeviceListScreen | 6-8 | 250-300 | 🟡 IN PROGRESS |
| 6.3: FileBrowserScreen | 8-10 | 500-600 | ⏳ TODO |
| **PHASE 4 TOTAL** | **22-26** | **1,225-1,375** | **🚀** |

---

## 🚀 Beyond Task 6.2

### Task 6.3: FileBrowserScreen (Spec 8.3) - Session 17+
- Load drives and navigate folders
- Breadcrumb navigation
- File download with progress
- Password-protected files
- Real-time file updates
- Device offline indicator

### Estimated Timeline
- Session 16: Task 6.2 (DeviceListScreen) ← YOU ARE HERE
- Session 17: Task 6.3 (FileBrowserScreen)
- Session 18: Bug fixes, refactoring, deployment prep

---

## 📞 Quick Reference

### TDD Cycle Reminder
1. **RED**: Write failing tests from Spec 8.2
2. **GREEN**: Implement DeviceListScreen to pass tests
3. **REFACTOR**: Code quality, extract components
4. **COMMIT**: Git commit with SPECS reference

### Key Testing Patterns (from LoginScreen)
```typescript
// Mock service
jest.mock('../../src/services/device.service');

// Mock navigation
(useNavigation as jest.Mock).mockReturnValue({
  navigate: jest.fn(),
});

// Test async operations
await waitFor(() => {
  expect(mockGetDevices).toHaveBeenCalled();
});
```

### Component Pattern (from LoginScreen)
```typescript
const DeviceListScreen: React.FC = () => {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadDevices = async () => {
      try {
        const data = await deviceService.getDevices();
        setDevices(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    loadDevices();
  }, []);

  return <View>{/* Render devices */}</View>;
};
```

---

## ⚠️ Common Pitfalls to Avoid

1. **Don't forget WebSocket subscription cleanup**
   ```typescript
   useEffect(() => {
     ws.subscribe(channel, handler);
     return () => ws.unsubscribe(channel); // Cleanup!
   }, []);
   ```

2. **Don't hardcode API URLs**
   - Use environment variable: `process.env.REACT_APP_API_URL`

3. **Don't forget error handling**
   - Network errors, 401 unauthorized, validation failures

4. **Don't skip test mocks**
   - Mock every external service (device.service, websocket, navigation)

5. **Don't write implementation before tests**
   - RED phase first, then GREEN

---

## 🎉 Final Notes

**Backend is production-ready** with all 294+ tests passing.  
**Frontend is off to a strong start** with LoginScreen complete.  
**TDD methodology is working** - tests drive clear design.  
**Time estimates accurate** - 2-3 hours per screen component.  

You're in excellent shape to complete Phase 4 in 3-4 total sessions!

---

## 📝 Session Checklist

Before starting Session 16:
- [ ] Read this document
- [ ] Review [SESSION_15_PHASE_4_KICKOFF.md](SESSION_15_PHASE_4_KICKOFF.md)
- [ ] Check [.claude/SPECS.md](.claude/SPECS.md#spec-82-devicelistscreen) Spec 8.2
- [ ] Verify backend is running (API endpoints ready)
- [ ] cd frontend && npm install (if needed)

---

**Ready for Session 16! Let's build DeviceListScreen! 🚀**

---

**Session 15 Summary**:
- ✅ LoginScreen implemented (8 tests, 475 LOC)
- ✅ AuthService fully functional
- ✅ Frontend project structure complete
- ✅ All code committed with clean history

**Session 16 Goals**:
- ✅ Task 6.2: DeviceListScreen (6-8 tests, 250-300 LOC)
- ✅ Service layer for device management
- ✅ WebSocket integration for real-time updates
- ✅ Git commit with full description

**Phase 4 Progress**: 2/3 tasks (after Session 16)  
**Project Timeline**: On track for completion in Weeks 10-12 ✅
