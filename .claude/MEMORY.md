# MEMORY.md: Persistent Session Context Index

This file serves as an index of persistent memory files for future Claude sessions. Each entry helps AI agents understand project context without re-reading full documents.

**How to use**: Link to specific memory files below when they're relevant to the task.

## Core Project Context

- **Project**: PCS (Personal Cloud Storage) — make local hard drives accessible online
- **Status**: 🏗️ Phase 1 - Foundation (Weeks 1-3)
- **Created**: 2026-09-07
- **Repo**: `/c/Users/Sahil Kumar/Desktop/MyProjects/PCS`

## Memory Files Index

### Session-Specific Learning

#### Session 1: Project Initialization (2026-09-07)
- [session-1-initialization-complete.md](../memory/session-1-initialization-complete.md) — Complete initialization with all documentation
- [tech-stack-decisions.md](../memory/tech-stack-decisions.md) — Why we chose NestJS, PostgreSQL, React Native, Sish
- [tdd-enforcement-strategy.md](../memory/tdd-enforcement-strategy.md) — How TDD is enforced in this project
- [phase-1-implementation-plan.md](../memory/phase-1-implementation-plan.md) — Week-by-week Phase 1 breakdown

---

## How to Update Memory

When a Claude session ends, save discoveries using this format:

```markdown
---
name: brief-kebab-case-slug
description: One-line summary for relevance filtering
metadata:
  type: user | feedback | project | reference
  date_created: YYYY-MM-DD
---

## Content

Rule or fact, then:
- **Why**: The reason this matters
- **How to apply**: When/where to use this knowledge
```

**Example Memory File**:

```markdown
---
name: tech-stack-decisions
description: Why we chose specific technologies (TypeScript, NestJS, PostgreSQL)
metadata:
  type: project
  date_created: 2026-09-07
---

## Technology Stack Decisions

### Why NestJS over Express
- **Why**: NestJS provides built-in dependency injection, testing utilities, and decorator-based structure that enforces TDD early
- **How to apply**: When implementing backend features, leverage NestJS's TestingModule for unit/integration tests

### Why PostgreSQL over MongoDB
- **Why**: ACID compliance needed for complex transactions (device registration, file permissions), complex hierarchical queries (folder structures)
- **How to apply**: Use foreign keys, indexes, and transactions for data consistency

### Why React Native instead of separate web/mobile
- **Why**: Code sharing across web/iOS/Android reduces dev time, Expo provides fast iteration
- **How to apply**: Use platform-specific code sparingly; prefer React Native Paper components for cross-platform UI
```

## Key Files to Preserve Across Sessions

```
.claude/
├── CLAUDE.md        ← AI agent instructions (rarely changes)
├── SPECS.md         ← TDD specifications (reference for implementation)
├── DEVELOPMENT.md   ← Coding standards (reference, update if standards change)
└── MEMORY.md        ← THIS FILE (session memories)

docs/
├── ARCHITECTURE.md  ← System design (update after major design decisions)
├── API.md           ← Endpoint specs (update as APIs change)
└── DATABASE.md      ← Schema docs (update after migrations)
```

## Session End Checklist

Before ending a session, save learnings:

- [ ] Did we make architectural decisions? → Save to `project_decisions.md`
- [ ] Did we discover bugs/issues? → Save to `known_issues.md`
- [ ] Did we identify performance bottlenecks? → Save to `performance_notes.md`
- [ ] Did we establish coding patterns? → Update `DEVELOPMENT.md`
- [ ] Did we update SPECS? → Note changes in version control

---

**Last Updated**: 2026-09-07 (Session 1: Project Initialization Complete)  
**Session 1 Completed**: All documentation, specs, architecture created  
**Next Update**: After implementing Phase 1 modules (auth, device registration)

