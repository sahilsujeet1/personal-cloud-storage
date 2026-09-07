---
name: tdd-enforcement-strategy
description: How Test-Driven Development is enforced and the workflow for this project
metadata:
  type: feedback
  date_created: 2026-09-07
---

## TDD Enforcement Strategy

**Critical Rule**: No implementation without tests. Ever.

### The Cycle (Non-Negotiable)

```
RED → GREEN → REFACTOR → COMMIT
  1      2        3         4
```

**1. RED Phase**
- Write failing test first (before ANY implementation code)
- Test must fail with clear error message
- Test should be as simple as possible
- Run: `npm run test:watch`

**2. GREEN Phase**
- Write minimum code to make test pass
- Don't over-engineer or "do it right"
- Focus only on making the test pass
- Tests should turn green

**3. REFACTOR Phase**
- Improve code while keeping tests green
- Extract constants, simplify logic, improve readability
- Run tests continuously: `npm run test:watch`
- Tests must still be green

**4. COMMIT Phase**
- Commit only when tests pass
- Reference SPECS.md test name in commit message
- Example: `git commit -m "feat(auth): implement register (SPEC: should create user with valid credentials)"`

### Why This Matters

**Why TDD in This Project**:
- Prevents bugs before they happen
- Specifications (SPECS.md) drive development
- Every feature is testable by design
- Refactoring is safe (tests catch regressions)
- Code is self-documenting (tests show expected behavior)

### Test Specification Format

All tests follow this format (from SPECS.md):

```typescript
describe('AuthService.register()', () => {
  it('should create new user with valid credentials', () => {
    // GIVEN: setup test data
    const data = { email: 'user@example.com', password: 'Pass123!' };

    // WHEN: call the function
    const result = await authService.register(data);

    // THEN: verify expectations
    expect(result.userId).toBeDefined();
    expect(result.email).toBe('user@example.com');
  });
});
```

**Every test spec in SPECS.md has**:
- Clear GIVEN (setup)
- Clear WHEN (action)
- Clear THEN (verification)

### Test Coverage Expectations

| Type | Coverage | Examples |
|------|----------|----------|
| Unit Tests | 80%+ | Individual functions, services |
| Integration Tests | Critical paths | API endpoints with database |
| E2E Tests | User workflows | Login → browse files → download |

**Coverage is checked**:
```bash
npm run test:coverage
# Must be > 80% for all new code
```

### Enforcing TDD in Code Review

When reviewing code:

1. **Were tests written first?**
   - Code review should check git history
   - Test commit should come before implementation commit
   - If not, request changes

2. **Do tests match SPECS.md?**
   - Every test should reference line from SPECS.md
   - All edge cases from SPECS should be tested
   - If not, request updates to tests

3. **Is coverage sufficient?**
   - Run `npm run test:coverage`
   - Must be > 80%
   - If not, add more tests

4. **Do tests actually test the feature?**
   - Not just checking return type exists
   - Actually verifying behavior
   - Test should fail if implementation breaks

### Common TDD Mistakes to Avoid

❌ **Writing implementation first**
- Leads to untestable code
- Tests become afterthoughts
- Coverage is low

✅ **Write test first**
- Code is testable by design
- Test guides implementation
- Coverage is high

---

❌ **Testing implementation details**
- Tests break when refactoring
- Tests are too specific
- False sense of coverage

✅ **Test behavior, not implementation**
- Tests focus on what function does
- Can refactor without breaking tests
- More resilient to changes

---

❌ **Large tests that test many things**
- Hard to debug when failing
- Unclear what broke
- Slow test execution

✅ **Small tests that test one thing**
- Easy to debug
- Clear what broke
- Fast execution

---

❌ **No test for error cases**
- Code crashes in production
- Only happy path tested
- Low quality

✅ **Test happy path AND error cases**
- Code handles errors gracefully
- Every branch tested
- Production-ready

### Running Tests During Development

**Keep tests running constantly**:
```bash
npm run test:watch -- auth.service.spec.ts
# Watch mode: tests re-run on file changes
# Perfect for TDD cycle
```

**When tests fail**:
1. Read failure message carefully
2. Understand what test expects
3. Implement code to match expectations
4. Watch tests turn green

**When implementing**:
1. Open test file alongside implementation
2. Keep test:watch running
3. Write one line of code
4. Tests re-run automatically
5. See feedback immediately

### Test File Organization

**Unit Tests** (`backend/tests/unit/`)
```
auth.service.spec.ts       ← Tests for AuthService
device.service.spec.ts     ← Tests for DeviceService
```

**Integration Tests** (`backend/tests/integration/`)
```
auth.controller.spec.ts    ← API endpoint tests
device.controller.spec.ts  ← API endpoint tests
```

**E2E Tests** (`frontend/__tests__/`)
```
login.e2e.spec.ts          ← Full user flow
device-list.e2e.spec.ts    ← Full user flow
```

### Mock vs Real Dependencies

**Use mocks for**:
- External APIs
- File system access
- Email sending
- Time-dependent code

**Use real dependencies for**:
- Database (test database)
- Redis (test instance)
- Core business logic

**Example**:
```typescript
// Mock external service
const mockEmailService = {
  send: jest.fn(),
};

// Real database
const db = await testDatabase.connect();

// Test uses real DB, mocked email
await authService.register(data); // Uses real DB, mocked email service
```

### Debugging Failed Tests

**When a test fails**:

1. **Read the assertion error**
   ```
   Expected: "user@example.com"
   Received: "invalid.email"
   ```

2. **Check the GIVEN (setup)**
   - Are test fixtures correct?
   - Is database in right state?

3. **Check the WHEN (action)**
   - Are parameters correct?
   - Did function actually run?

4. **Check the THEN (expectations)**
   - Are assertions correct?
   - Did we expect the right thing?

5. **Debug with console logs** (temporary)
   ```typescript
   console.log('Register input:', data);
   const result = await authService.register(data);
   console.log('Register result:', result);
   expect(...).toBe(...);
   ```

6. **Run test in isolation**
   ```bash
   npm test -- --testNamePattern="should create user"
   # Run only this test
   ```

### Continuous Integration (GitHub Actions)

Tests must pass in CI before merging:

1. **PR created** → GitHub Actions starts
2. **Run linter** → Check code style
3. **Run type check** → TypeScript validation
4. **Run unit tests** → All must pass
5. **Run integration tests** → All must pass
6. **Check coverage** → Must be > 80%
7. **If all pass** → PR ready for review
8. **If any fail** → Fix and push again

**Don't merge PRs with failing tests.**

### Test Discipline Rules

| Rule | Why | How |
|------|-----|-----|
| Write test first | Tests drive design | Use test:watch mode |
| Tests must be small | Easy to debug | One assertion per test (usually) |
| Tests must be independent | Can run in any order | No shared state between tests |
| Tests must be fast | Developers run them frequently | < 100ms per test ideally |
| Tests must match SPECS | Specs are the contract | Reference SPECS.md in test comment |
| Coverage > 80% | High confidence | Run test:coverage after changes |
| All tests pass before commit | No broken code in history | Check `npm run test` before git commit |

---

**Remember**: In this project, **tests are not optional**. They are the specification, the documentation, and the safety net. Follow TDD strictly, and the code will be correct, maintainable, and scalable.

