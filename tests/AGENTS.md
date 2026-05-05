# tests/ — Testing Guide

**Technology**: bun:test (Bun's built-in test runner)
**Parent Context**: This extends [../AGENTS.md](../AGENTS.md)

## Development Commands

### Running Tests

```
bun test                                     # All tests
bun test tests/config.test.ts               # Single test file
bun test --watch                            # Watch mode
bun test --coverage                         # Coverage report
```

### Pre-Commit

Tests are NOT run in the pre-commit hook (only `typecheck` + `lint-staged`). Run tests manually before pushing.

## Architecture & Patterns

### Directory Structure

```
tests/
├── config.test.ts                           # Config defaults and type checks
├── ai-provider-config.test.ts              # AI provider configuration tests
├── anthropic-provider.test.ts              # Anthropic provider integration
├── openai-chat-completion-provider.test.ts # OpenAI chat completion provider
├── opencode-provider.test.ts               # OpenCode provider integration
├── language-detector.test.ts               # Language detection (franc-min)
├── privacy.test.ts                         # PII detection and redaction
├── tags.test.ts                            # Git-based tag extraction
├── memory-scope.test.ts                    # Memory scope (project/all-projects)
├── project-scope.test.ts                   # Project-level scoping
├── tool-scope.test.ts                      # Tool scope behavior
├── profile-tool-runtime.test.ts            # Profile tool runtime tests
├── profile-write.test.ts                   # Profile write operations
├── config-resolution.test.ts               # Config resolution / merging
├── windows-path.test.ts                    # Windows path compatibility
├── plugin-loader-contract.test.ts          # Plugin loader contract tests
├── vector-search-backend-integration.test.ts  # Vector search integration
└── vector-backends/                        # Backend-specific tests
    ├── backend-factory.test.ts
    ├── exact-scan-backend.test.ts
    ├── migration-fallback.test.ts
    └── usearch-backend.test.ts
```

### Test Conventions

- ✅ **DO**: Use named imports from `bun:test`
  - Example: `tests/privacy.test.ts` — `import { describe, it, expect } from "bun:test"`
  - Pattern: One `describe` per module, nested `describe`s for logical grouping

- ✅ **DO**: Import source modules via dynamic ESM `await import()`
  - Example: `tests/config.test.ts:12` — `const { CONFIG, isConfigured } = await import("../src/config.js")`
  - Reason: Prevents early side effects, allows environment mocking before import

- ✅ **DO**: Use `mkdtempSync` for tests needing filesystem isolation
  - Example: `tests/config.test.ts:6` — `const home = mkdtempSync(join(tmpdir(), "opencode-mem-test-"))`
  - Always restore env vars in `afterAll()`

- ❌ **DON'T**: Mutate global state without restoration
  - Example: Forgetting to restore `process.env.HOME` in `afterAll()` causes cascading failures

- ❌ **DON'T**: Use static ESM imports for source modules that use global state
  - These modules may access HOME, config, or singleton state before you can mock them

### Test File Naming

- Files end in `.test.ts`
- Mirrors `src/` structure where possible
- Grouped tests go in subdirectories (e.g., `tests/vector-backends/`)

## Key Files

### Core (understand these first)

- `tests/config.test.ts` — Reference example for test patterns, temp directory isolation, env mocking
- `tests/privacy.test.ts` — Clean unit test pattern with multiple edge cases

### Integration Tests

- `tests/vector-search-backend-integration.test.ts` — Full integration test for vector search
- `tests/memory-scope.test.ts` — Scope behavior across project/all-projects

### Provider Tests

- `tests/anthropic-provider.test.ts` — Anthropic provider integration
- `tests/opencode-provider.test.ts` — OpenCode provider integration
- `tests/ai-provider-config.test.ts` — AI provider configuration

## Quick Search Commands

```
# Find all test files
ls tests/*.test.ts

# Find all describe blocks
rg -n "describe\(" tests/

# Find all test cases
rg -n "^\s*it\(" tests/

# Find dynamic imports in tests
rg "await import" tests/

# Find mkdtempSync usage for isolation patterns
rg "mkdtempSync" tests/
```

## Common Gotchas

- **Environment Variables**: Some tests mock `HOME`/`USERPROFILE`. Always restore in `afterAll()` — see `tests/config.test.ts:14-17`
- **Dynamic Imports**: Source modules are imported with `.js` extensions via `await import()` — this is intentional for ESM compatibility
- **Global State**: `src/config.ts` exports mutable `CONFIG` and `isConfigured()` that depend on runtime state. Mock HOME before importing config
- **File System**: Tests that create temporary files create them under `tmpdir()` / `mkdtempSync`, never in the project directory

## Testing Guidelines

### Unit Tests

- Location: `tests/` (mirrors `src/` structure)
- Framework: `bun:test`
- Pattern: `describe` → `it` with `expect` assertions
- Run before committing (see pre-PR below)

### Running Tests

```
bun test                          # All tests
bun test tests/config.test.ts    # Single file
```

## Pre-PR Validation

```bash
bun run typecheck && bun run format:check && bun run build && bun test
```
