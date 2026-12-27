# LIFE OS — Security & Privacy (`SECURITY.md`)

## 1. Local-First & Zero Telemetry Policy

- LIFE OS transmits **zero** personal data, metrics, crash reports, or analytics to external servers.
- Content Security Policy (CSP) in `tauri.conf.json` restricts network connections strictly to `'self'` and loopback (`http://127.0.0.1:11434`, `http://localhost:11434`).
- No remote scripts, remote fonts, remote images, or cloud SDKs are bundled or loaded.
- Ollama cloud models (e.g., `*:cloud` / `*-cloud`) are automatically excluded from the model registry.

## 2. Encryption Architecture

### Master Key Management
- On first run, LIFE OS generates a cryptographically random 256-bit **Master Encryption Key (MEK)** using `OsRng`.
- On Windows, the MEK is protected using **Windows DPAPI** (`CryptProtectData` / `CryptUnprotectData` bound to the current Windows user profile) and stored in `<data_root>/settings/key.dpapi`.
- No encryption key or password is ever hardcoded in source code or binaries.

### Encrypted Fields & Sensitive Content
- **Journal Entries** can be encrypted at rest using **AES-256-GCM** with a fresh random 96-bit nonce per record (`v1:<base64(nonce||ciphertext||tag)>`).
- **Encrypted Backups (`.lifeosbak`)**: Full snapshots of the SQLite database (via SQLite online `VACUUM INTO`) are compressed and encrypted using **Argon2id** key derivation (from the user's backup passphrase) + **AES-256-GCM** authenticated encryption, with a SHA-256 integrity checksum stored in `backups`.
- **Database App-Lock**: Users can set an optional local unlock passphrase (stored solely as an Argon2id hash with random salt in `settings/config.json`) to lock the LIFE OS desktop interface when stepping away.

### Note on Whole-File SQLCipher
Because building OpenSSL + SQLCipher statically across Windows MSVC + Strawberry toolchains introduces fragile native build dependencies, LIFE OS uses bundled SQLite 3 + **application-layer AES-256-GCM authenticated encryption** (with DPAPI-protected keys) for private content and Argon2id + AES-256-GCM for encrypted backups. For full-disk database encryption at rest, users on Windows can additionally keep `D:\LIFE_OS_DATA\` on a BitLocker-encrypted volume. This limitation is documented transparently in the Privacy Dashboard.

## 3. Input Validation & Safe File Handling

- Every SQL query uses **parameterized bindings** (`params![]`) — zero string interpolation of user inputs into SQL.
- All file attachment imports, note exports, and backup restores enforce **path canonicalization & traversal guards** (rejecting `..`, absolute escapes outside `<data_root>`, and disallowed targets).
- Attachments are stored on disk under `<data_root>/attachments/<category>/<uuid>_<sanitized_name>` rather than bloating SQLite.

## 4. AI Safety & Permission Boundaries

- **Loopback enforcement**: Requests to Ollama verify the parsed URL host is strictly `127.0.0.1`, `localhost`, or `::1`.
- **Explicit data permissions** (configured in Settings → AI & Privacy):
  - `ai_access_journal` (default: `false`) — controls both RAG indexing and AI tool reads of journal entries.
  - `ai_access_finance` (default: `true` summary-only) — numerical totals always come from Rust integer queries, never LLM guesses.
  - `ai_access_notes` (default: `true`) — honors per-folder `exclude_from_rag` flags.
  - `ai_memory_enabled` (default: `true`) — user can inspect/edit/delete every memory item.
- **No unrestricted SQL**: AI tools map to a closed enum of validated Rust functions.
- **Human-in-the-loop mutations**: Any AI tool that creates, modifies, or deletes user data enters a visible pending-approval card in chat; nothing writes to the DB without explicit user confirmation.
- **Audit trail**: Every tool call (approved or rejected) is recorded in `ai_tool_history` and `audit_logs`.

## 5. Optional User-Supplied API Key Rotation

- **Default remains 100% local Ollama.** LIFE OS never silently falls back from Ollama to a cloud provider.
- Users may explicitly opt into **API Key Rotation** in **Settings → AI & RAG** by adding their own keys for Google Gemini, OpenRouter, Groq, OpenAI, or any custom OpenAI-compatible endpoint.
- Every API key is encrypted at rest using **Windows DPAPI + AES-256-GCM** (`ai_api_keys.api_key_enc`), and only masked previews (`AIza••••9xyz`) are ever returned to the frontend UI.
- Outgoing provider requests happen strictly inside the Rust backend over TLS (`rustls-tls`).
- On HTTP `429` (rate limit), `402`/quota exhaustion, or provider errors, the key is placed on cooldown (`rate_limited` / `exhausted` / `error`), and the backend automatically rotates to the next active key by priority order. Every rotation event is recorded in `audit_logs`.

## 6. Honest Network Scope Disclosure

LIFE OS itself opens **no listening sockets** on LAN or WAN and makes **no external network calls**. However, the operating system or a separately installed Ollama daemon may have their own network configurations; users who want strict air-gapping can block Ollama outbound rules in Windows Defender Firewall.
