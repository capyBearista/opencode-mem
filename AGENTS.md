# opencode-mem

## Overview

- **Type**: single project — an OpenCode plugin
- **Stack**: TypeScript (strict) / OpenCode Plugin SDK
- **Package manager**: Bun
- **Build system**: `tsc` (TypeScript compiler)
- **Runtime**: Bun / Node.js

opencode-mem is a persistent memory system for AI coding agents that enables long-term context retention across sessions using a local vector database (SQLite + USearch). This AGENTS.md is the authoritative source for development guidelines. The `tests/` directory has its own `tests/AGENTS.md` with test-specific guidance.

<!-- bootstrap:managed:start core-commands -->

## Core Commands

### Development

| Command                | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `bun run build`        | Compile TypeScript and copy web assets to `dist/`                 |
| `bun run dev`          | Watch mode: `tsc --watch`                                         |
| `bun run typecheck`    | Type-check only: `tsc --noEmit`                                   |
| `bun run format`       | Format all source: `prettier --write "src/**/*.{ts,js,css,html}"` |
| `bun run format:check` | Check formatting only (no write)                                  |

### Quality Gates (run before PR)

```
bun run typecheck && bun run format:check && bun run build
```

### Running Tests

```
bun test                           # All tests
bun test tests/config.test.ts     # Single test file
```

<!-- bootstrap:managed:end core-commands -->

## Universal Development Rules

### Code Quality (MUST)

- **MUST** use TypeScript strict mode (`"strict": true` in `tsconfig.json:20`)
- **MUST** include tests for all new features
- **MUST** run `bun run typecheck` before opening a PR
- **MUST NOT** commit secrets, API keys, or tokens (`.env` files are gitignored)
- **MUST NOT** bypass type errors with `@ts-ignore` or `as any` without explicit justification
- **MUST** use `verbatimModuleSyntax: true` — all type imports must use `import type`

### Best Practices (SHOULD)

- **SHOULD** prefer explicit return types on public API functions
- **SHOULD** use `try/catch` around async operations that may fail (see pattern at `src/services/client.ts:111-138`)
- **SHOULD** keep functions focused and under 50 lines
- **SHOULD** use `const` over `let` wherever possible

### Anti-Patterns (MUST NOT)

- **MUST NOT** use `any` without justification — prefer `unknown` and type narrowing
- **MUST NOT** push directly to `main`
- **MUST NOT** import from `../package.json` outside the plugin entry point; use `src/config.ts` for config
- **MUST NOT** use default exports for plugin hooks — use named exports (`export const PluginName = async (...) => {...}`)

## Project Structure

<!-- bootstrap:managed:start structure-map -->

```
opencode-mem/
├── src/
│   ├── plugin.ts              # Plugin entry point (named export)
│   ├── index.ts               # Main plugin logic: hooks, memory tool
│   ├── config.ts              # Configuration loading, defaults, merging
│   ├── services/
│   │   ├── ai/                # AI provider integrations (OpenAI, Anthropic, Google Gemini, OpenCode) with provider factory, session management, and tool schemas
│   │   ├── sqlite/            # SQLite shard management, vector search, connections
│   │   ├── user-profile/      # User profile learning and management
│   │   ├── user-prompt/       # User prompt capture and management
│   │   ├── vector-backends/   # USearch and ExactScan vector backends
│   │   ├── client.ts          # LocalMemoryClient: core add/search/list/delete API
│   │   ├── embedding.ts       # Embedding service (local + API models)
│   │   ├── api-handlers.ts    # API request handlers for memory operations (list, add, delete)
│   │   ├── auto-capture.ts    # Automatic memory extraction from sessions
│   │   ├── context.ts         # Memory context formatting for prompts
│   │   ├── privacy.ts         # PII detection and redaction
│   │   ├── language-detector.ts  # Language detection (franc-min)
│   │   ├── deduplication-service.ts
│   │   ├── cleanup-service.ts
│   │   ├── migration-service.ts
│   │   ├── tags.ts            # Git-based tag extraction
│   │   ├── user-memory-learning.ts  # User memory learning and profile extraction
│   │   ├── jsonc.ts           # JSONC comment stripping
│   │   ├── secret-resolver.ts # API key resolution (env://, file://, literal)
│   │   ├── logger.ts
│   │   ├── web-server.ts      # Built-in web UI server
│   │   └── web-server-worker.ts
│   ├── types/
│   │   ├── index.ts           # MemoryType, MemoryMetadata, AIProviderType
│   │   └── usearch.d.ts       # USearch type declarations
│   └── web/                   # Web UI assets (served from dist/web/)
├── tests/                     # Test suite (bun:test) → see tests/AGENTS.md
├── dist/                      # Build output (gitignored)
├── docs/internal/             # Internal documentation
└── .github/workflows/         # CI/CD (release on v* tags)
```

<!-- bootstrap:managed:end structure-map -->

<!-- bootstrap:managed:start jit-index -->

## Quick Find Commands

### Code Navigation

```
# Find a service module
rg -n "^export (class|const|function)" src/services/

# Find tool definitions
rg -n "tool({" src/

# Find hook implementations
rg -n "(chat\.message|session\.idle|session\.compacted)" src/

# Find type definitions
rg -n "^export (type|interface)" src/

# Find config keys
rg -n "CONFIG\." src/
```

### Dependency Analysis

```
# Check what depends on a package
bun pm ls | grep <package-name>

# Find imports of a module
rg "from.*<module-name>" src/
```

<!-- bootstrap:managed:end jit-index -->

## Security Guidelines

### Secrets Management

- **NEVER** commit tokens, API keys, or credentials
- API keys support three formats: direct value, `env://VAR_NAME`, or `file:///path/to/key` (see `src/services/secret-resolver.ts`)
- Use `.env.local` for local secrets (already in `.gitignore:23`)
- The `.npmrc` contains `${NODE_AUTH_TOKEN}` — this is a CI var reference, not a secret

### Safe Operations

- Review generated `bash` commands before execution
- Confirm before: `git push --force`, `rm -rf`, destructive file operations
- The plugin creates data in `~/.opencode-mem/` — never delete this without understanding consequences

## Git Workflow

- Branch from `main` for features: `feature/description`
- Use Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`
- Squash commits on merge
- Delete branches after merge

<!-- bootstrap:managed:start pre-pr-validation -->

## Pre-PR Validation

```bash
bun run typecheck && bun run format:check && bun run build && bun test
```

<!-- bootstrap:managed:end pre-pr-validation -->

## Testing Strategy

### Unit Tests

- Location: `tests/` (co-located with `src/` mirror structure)
- Framework: `bun:test` (`import { describe, it, expect } from "bun:test"`)
- Pattern: See `tests/config.test.ts` for a well-structured example
- Run before committing (enforced by husky pre-commit hook at `.husky/pre-commit`)

### Conventions

- Test files use `.test.ts` extension
- Tests import source modules via `await import("../src/...")` (dynamic ESM)
- Use temporary directories for tests that need filesystem isolation (see `tests/config.test.ts:6-9` for `mkdtempSync` pattern)

See `tests/AGENTS.md` for detailed testing guidance.

## Available Tools

You have access to:

- Standard bash tools (`rg`, `git`, `bun`, etc.)
- GitHub CLI (`gh`) for issues, PRs, releases
- Bun's built-in test runner (`bun test`)

### Tool Permissions

- ✅ Read any file
- ✅ Write code files
- ✅ Run tests, linters, type checkers
- ❌ Edit `.env` files (ask first)
- ❌ Force push to `main` (ask first)
- ❌ Delete `~/.opencode-mem/` data directories (ask first)

<!-- bootstrap:managed:start subdir-index -->

## Specialized Context

When working in specific directories, refer to their AGENTS.md:

- Testing: `tests/AGENTS.md`

These files provide detailed, context-specific guidance.

<!-- bootstrap:managed:end subdir-index -->

## Project Keywords & Context

- **"memory"** — A stored piece of knowledge indexed by vector embedding (add/search/list/forget via the `memory` tool)
- **"shard"** — A SQLite database file that holds a subset of vector embeddings; sharded by user/project scope
- **"auto-capture"** — Automatic memory extraction from session chat messages using an AI provider
- **"user profile"** — Learned preferences, patterns, and workflows stored per-user across sessions
- **"containerTag"** — A `opencode_<scope>_<hash>` string identifying a project or user for shard routing
- **"USearch"** — In-memory vector similarity index (preferred backend)
- **"ExactScan"** — Fallback vector search that scans all vectors linearly (used when USearch is unavailable)
- **"opencodeProvider"** — Uses OpenCode's already-configured AI providers (no separate API key); falls back to `memoryProvider`/`memoryApiKey` manual config
- **"warmup"** — Initial loading of the embedding model into memory; gated by `Symbol.for("opencode-mem.plugin.warmedup")` global singleton

## Repository Map

A full codemap is available at `codemap.md` in the project root.

Before working on **ANY** task, **ALWAYS** read `codemap.md` to understand:

- Project architecture and entry points
- Directory responsibilities and design patterns
- Data flow and integration points between modules

For work on a specific folder, also read that folder's `codemap.md`.
