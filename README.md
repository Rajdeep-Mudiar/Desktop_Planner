# LIFE OS — Your Personal Operating System

A complete **local-first, privacy-focused Windows desktop application** built with **Tauri 2 (Rust)**, **React 18**, **TypeScript**, **Tailwind CSS**, **SQLite**, and **local Ollama AI**.

Visual design extracted directly from the reference images in `images/` — warm cream canvas, pastel lavender sidebar, tactile soft claymorphism cards, and bundled 3D pastel clay illustrations.

## Features

- **Core Productivity**: Customizable Dashboard, Multi-Year Goals + interactive **Goal Mountain**, Task Manager (List + Kanban + Subtasks + Tags + Linking), Calendar (Month/Agenda/Year + Recurrences), Habit Tracker (Weekly Grid + 28-Day Heatmap + Rest Days).
- **Personal Tracking**: Mood Tracker, Private Journal (Markdown + Templates + **AES-256-GCM encryption** + per-entry AI toggle), **Year in Pixels** (365/366-day interactive grid), Health & Wellness (Water, Sleep, Exercise, Weight), Personal Finance (**exact integer minor-unit math**, budgets, savings goals, subscriptions, CSV export).
- **Knowledge & Growth**: Notes (Folders, Markdown, `[[wikilinks]]`, backlinks, per-folder RAG exclusion), Learning & Skills, Academics (Semesters, Subjects, Assignments, Attendance), Projects, Focus Mode (Pomodoro / Deep Work / Fullscreen).
- **Local AI (`LIFE OS AI`)**: Connects by default strictly to localhost **Ollama** (`127.0.0.1:11434`), excludes cloud-tagged Ollama models automatically, supports streaming chat, Daily Planner, Goal Coach, Journal Analyst, Finance Analyst, Coding mode, local RAG (`nomic-embed-text:latest`), AI Memory, and **human-approved tool calling**. Also includes an **optional opt-in API Key Rotation** mode (**Settings → AI & RAG**) where users can store multiple encrypted keys (**Gemini, OpenRouter, Groq, OpenAI, or any custom OpenAI-compatible URL**) with automatic failover rotation when a key hits rate limits or quota exhaustion.
- **System & Security**: Windows DPAPI master key protection, Argon2id App Lock passphrase, encrypted `.lifeosbak` backups + safe restore, configurable storage root (`D:\LIFE_OS_DATA\` default), System Tray, Zero Telemetry.

## Documentation

- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) — Extracted pastel clay color tokens, typography, spacing, and components.
- [ARCHITECTURE.md](ARCHITECTURE.md) — Local-first desktop architecture, storage layout, RAG pipeline, and integer finance design.
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — Normalized SQLite schema across 40+ tables.
- [SECURITY.md](SECURITY.md) — Encryption, DPAPI, loopback validation, and AI permission model.
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) — Phase status, verification, and known limitations.

## Prerequisites

- Node.js 20+ & npm
- Rust (`x86_64-pc-windows-msvc`) + Visual Studio Build Tools / Windows SDK
- Microsoft Edge WebView2 Runtime (preinstalled on Windows 10/11)
- Optional: [Ollama](https://ollama.com) running locally on `127.0.0.1:11434`

## Development & Build Commands

```bash
# Install frontend packages
npm install

# Run frontend unit tests
npm test

# Run Rust backend unit tests
cd src-tauri && cargo test --lib

# Build frontend only
npm run build

# Run full desktop app in dev mode
npm run tauri:dev

# Build production Windows executable & installer (NSIS / MSI)
npm run tauri:build
```

## Ollama Model Roles (Local Only)

Default registry roles (uses already-installed local models, never downloads automatically):
- Primary Assistant: `qwen3:latest`
- Coding Assistant: `qwen2.5-coder:7b`
- Vision Assistant: `minicpm-v:latest`
- Lightweight Fallback: `llama3.2:1b`
- Embeddings (RAG): `nomic-embed-text:latest`

Cloud-tagged models (such as `gpt-oss:120b-cloud`) are automatically excluded.

## Local Storage & Backups

Default directory: `D:\LIFE_OS_DATA\` (configurable in **Settings → Data Manager**).
- Database: `database/lifeos.db`
- Backups: `backups/` (plain `.db` or Argon2id + AES-256-GCM encrypted `.lifeosbak`)
- Exports: `exports/` (JSON / CSV)
- DPAPI key: `settings/key.dpapi`

To restore a backup: open **Backups**, enter your passphrase if encrypted, and click **Restore**. LIFE OS automatically creates a `pre_restore_*.db` safety snapshot before replacing the active database.

## Publishing Auto-Updates (GitHub Releases)

LIFE OS includes **signed in-app auto-updates** via Tauri 2 (`tauri-plugin-updater` + `tauri-plugin-process`) pointing to:
`https://github.com/Rajdeep-Mudiar/Desktop_Planner/releases/latest/download/latest.json`

Whenever you want every installed user's desktop app to show **Update Available → Update Now**:

1. **One-time setup**: Add your private signing key (`C:\Users\Rajdeep\.tauri\lifeos.key` contents — keep it secret, never commit it!) as a GitHub Actions secret named `TAURI_SIGNING_PRIVATE_KEY` in **Repo Settings → Secrets and variables → Actions**.
2. **Release a new version**:
   - Bump `"version"` in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json` (e.g. `1.0.0` → `1.0.1`).
   - Commit, tag, and push:
     ```bash
     git tag v1.0.1
     git push origin main --tags
     ```
3. GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) automatically builds the signed Windows installer + `latest.json` and publishes a GitHub Release.
4. Every installed copy checks on launch (toggleable in **Settings → General**) or via **Check for Updates**, downloads the verified update, installs it, and relaunches without touching user data in `D:\LIFE_OS_DATA\`.

## Known Limitations

- Whole-file SQLCipher encryption is omitted in favor of bundled SQLite 3 + DPAPI-protected AES-256-GCM field encryption for journal entries and Argon2id+AES-256-GCM encrypted `.lifeosbak` backups (for full-disk DB encryption on Windows, store `D:\LIFE_OS_DATA\` on a BitLocker volume).
- Local voice assistant (`whisper.cpp` + Piper) is documented as an optional future binary integration and does not block any core or AI feature.
