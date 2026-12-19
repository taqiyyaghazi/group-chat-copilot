# Group Chat Copilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun prototype MVP lokal *Group Chat Copilot*—ruang diskusi real-time tanpa login dengan workspace bersama (Task, Decision, Open Question), panggilan `@ai` streaming, rangkuman AI on-demand lewat 9Router, dan antrean FIFO per workspace.

**Architecture:** Monorepo `pnpm workspaces` dengan tiga paket: `packages/shared` (skema Zod dan tipe event Socket.io sebagai satu sumber kebenaran), `apps/server` (Express + Socket.io + Drizzle ORM + PostgreSQL + Vercel AI SDK dengan dependency injection untuk pengujian), dan `apps/web` (React + Vite + Tailwind v4 + shadcn/ui). REST menangani pembuatan/penggabungan workspace, pemulihan sesi, dan pemuatan data awal/paginasi; Socket.io menangani pesan real-time, streaming AI, status antrean, presence, dan perubahan item workspace.

**Tech Stack:** Node.js 20+, pnpm workspaces, TypeScript (strict, ESM), Vitest, Supertest, socket.io-client, Express, Socket.io, PostgreSQL 16 (Docker Compose), Drizzle ORM, Zod, Vercel AI SDK (`ai`, `@ai-sdk/openai-compatible`), React, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui.

**Spec:** [docs/superpowers/specs/2026-12-19-group-chat-copilot-design.md](file:///home/taqiyyaghazi/projects/group-chat-copilot/docs/superpowers/specs/2026-12-19-group-chat-copilot-design.md)

---

## Global Constraints

- Node 20+, `pnpm workspaces`, TypeScript `strict: true`, ESM (`"type": "module"`).
- Semua paket menggunakan Vitest (`pnpm -r test`). Server menggunakan `supertest` dan `socket.io-client` untuk tes integrasi.
- PostgreSQL 16 lewat `docker-compose.yml` (service `db`, port `5432`, database `gcc`, database tes `gcc_test` dibuat lewat init script di `/docker-entrypoint-initdb.d/`). Tes DB men-truncate tabel di antara tes.
- Variabel `.env`: `DATABASE_URL`, `TEST_DATABASE_URL`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL=my-combo`, `AI_TIMEOUT_MS=60000`, `PORT=3001`.
- Port server `3001`. Web memakai Vite di port `5173` dengan proxy `/api` dan `/socket.io` (termasuk `ws: true`) ke `http://localhost:3001`.
- Frontend memakai Tailwind v4 (`@tailwindcss/vite`) dan shadcn/ui.
- ID: `messages.id` bertipe `bigint` identity (`generatedAlwaysAsIdentity`, diserialisasi sebagai `string` di JSON/socket) untuk urutan, cursor paginasi, dan `lastSummarizedMessageId`. Tabel lain memakai `uuid` (`defaultRandom()`).
- Batas validasi: nama peserta di-trim 1–32 karakter; isi pesan 1–4000 karakter; kode workspace `/^[A-Z0-9]{6}$/` (input dinormalisasi ke huruf besar). Pembuatan kode workspace di-retry jika bentrok (unique violation).
- Identitas sesi lewat `sessionToken`: header `x-session-token` untuk REST, `handshake.auth.sessionToken` untuk Socket.io.
- Deteksi `@ai` dengan regex `/(^|\s)@ai\b/i`.
- Konteks "Tanya AI": 30 pesan terakhir plus ringkasan item workspace aktif.
- AI gateway: `@ai-sdk/openai-compatible` (`createOpenAICompatible`). Jangan pakai `generateObject` mode `json_schema`/`tool`. Pakai `generateText` + ekstraksi JSON + `safeParse` Zod + retry 1× dengan pesan error validasi.
- Panggilan AI dibungkus dependency injection (`generateText` / `streamText` dapat diinjeksi) dan diberi timeout (`AI_TIMEOUT_MS`, default `60000`). Saat implementasi, cek versi paket `ai` yang terpasang dan gunakan mock model `ai/test` yang sesuai (mis. `MockLanguageModelV2` untuk v5).

## Review Focus

1. **Model combo membalas non-JSON atau timeout** → retry 1× untuk non-JSON/error Zod; jika tetap gagal atau timeout, tidak ada item tersimpan, pesan sistem error muncul di chat, dan antrean tetap memproses job berikutnya (diuji di Task 7, Task 8, Task 10).
2. **AI mengembalikan update untuk `id` halusinasi atau item yang sudah dihapus** → update diabaikan tanpa error dan dicatat di `skipped` (diuji di Task 9).
3. **Rangkum tanpa pesan baru** → pesan sistem `"Tidak ada pesan baru untuk dirangkum"` dikirim tanpa memanggil AI (diuji di Task 10).
4. **Peserta yang sama membuka dua tab atau refresh** → presence tidak dobel (di-dedup per `participantId`), dan identitas tetap sama lewat `localStorage` + `/api/session` (diuji di Task 5, Task 11).
5. **Peserta baru join saat AI sedang streaming atau ada antrean** → server langsung mengirim `ai:status` terkini ke socket yang baru bergabung (diuji di Task 10).

---

## Peta File

```
group-chat-copilot/
├─ package.json
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ docker-compose.yml
├─ docker/init-test-db.sql
├─ .env.example
├─ packages/shared/
│  ├─ package.json, tsconfig.json, vitest.config.ts
│  └─ src/
│     ├─ schemas.ts
│     ├─ events.ts
│     ├─ index.ts
│     └─ schemas.test.ts
├─ apps/server/
│  ├─ package.json, tsconfig.json, drizzle.config.ts, vitest.config.ts
│  ├─ drizzle/ (migrasi hasil drizzle-kit)
│  └─ src/
│     ├─ env.ts
│     ├─ db/
│     │  ├─ schema.ts
│     │  ├─ client.ts
│     │  └─ test-helpers.ts
│     ├─ services/
│     │  ├─ workspace.service.ts
│     │  ├─ message.service.ts
│     │  └─ item.service.ts
│     ├─ routes/
│     │  ├─ workspace.routes.ts
│     │  ├─ session.routes.ts
│     │  ├─ message.routes.ts
│     │  └─ item.routes.ts
│     ├─ ai/
│     │  ├─ queue.ts
│     │  ├─ client.ts
│     │  ├─ extract-json.ts
│     │  ├─ prompts.ts
│     │  ├─ merge.ts
│     │  └─ orchestrator.ts
│     ├─ socket/
│     │  ├─ presence.ts
│     │  └─ register.ts
│     ├─ app.ts
│     └─ index.ts
└─ apps/web/
   ├─ package.json, tsconfig.json, vite.config.ts, components.json
   └─ src/
      ├─ lib/
      │  ├─ session.ts
      │  ├─ api.ts
      │  └─ socket.ts
      ├─ state/
      │  ├─ chat-reducer.ts
      │  └─ items-reducer.ts
      ├─ components/
      │  ├─ LandingPage.tsx
      │  ├─ WorkspaceRoom.tsx
      │  ├─ ChatPanel.tsx
      │  ├─ WorkspacePanel.tsx
      │  ├─ ItemDialog.tsx
      │  └─ ui/ (komponen shadcn/ui)
      ├─ App.tsx
      └─ main.tsx
```

---

### Task 1: Scaffold Monorepo & Infrastruktur Lokal

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `docker-compose.yml`, `docker/init-test-db.sql`, `.env.example`
- Create: `packages/shared/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,src/smoke.test.ts}`
- Create: `apps/server/{package.json,tsconfig.json,vitest.config.ts,src/app.ts,src/index.ts,src/smoke.test.ts}`
- Create: `apps/web/{package.json,tsconfig.json,vite.config.ts,vitest.config.ts,index.html,src/main.tsx,src/App.tsx,src/index.css,src/smoke.test.ts}`

**Interfaces:**
- Produces:
  - Script root: `pnpm -r test`, `pnpm -r build`, `pnpm dev` (menjalankan `server` dan `web` paralel).
  - `apps/server/src/app.ts`: `createApp()` mengembalikan instance Express dengan `GET /api/health` → `{ ok: true }`.
  - Postgres 16 berjalan di `localhost:5432` dengan DB `gcc` dan `gcc_test`.

- [ ] **Step 1: Buat file konfigurasi root monorepo**
  Buat `pnpm-workspace.yaml` (`packages: ["apps/*", "packages/*"]`), `tsconfig.base.json` (target ES2022, module NodeNext/ESNext, `strict: true`, `skipLibCheck: true`), root `package.json`, `.env.example` (sesuai variabel di Global Constraints), `docker-compose.yml` (Postgres 16 service `db`, mount `./docker/init-test-db.sql` ke `/docker-entrypoint-initdb.d/01-init-test-db.sql`, healthcheck `pg_isready`), dan `docker/init-test-db.sql` (`CREATE DATABASE gcc_test;`).
- [ ] **Step 2: Buat skeleton `packages/shared`, `apps/server`, dan `apps/web`**
  Pasang dependensi inti (TypeScript, Vitest, Express, Socket.io, Drizzle ORM, `pg`, Zod, `ai`, `@ai-sdk/openai-compatible`, `supertest`, `socket.io-client`, React, Vite, `@tailwindcss/vite`). Inisialisasi shadcn/ui (`components.json` + komponen dasar di `src/components/ui`). Konfigurasikan Vite proxy `/api` dan `/socket.io` (`ws: true`) ke `http://localhost:3001`.
- [ ] **Step 3: Tambahkan satu smoke test di masing-masing paket**
  `smoke.test.ts` pada `shared`, `server` (`GET /api/health` → 200 `{ ok: true }`), dan `web` (`expect(true).toBe(true)`).
- [ ] **Step 4: Jalankan verifikasi scaffold**
  Run: `docker compose up -d db && docker compose ps`
  Expected: service `db` berstatus `healthy`.
  Run: `pnpm -r test && pnpm -r build`
  Expected: semua paket PASS dan build sukses tanpa error TypeScript.
- [ ] **Step 5: Commit**
  ```bash
  git add -A
  git commit -m "chore: scaffold pnpm monorepo, docker postgres, and base packages"
  ```

---

### Task 2: `packages/shared` — Skema Zod & Tipe Event Socket

**Files:**
- Create: `packages/shared/src/schemas.ts`
- Create: `packages/shared/src/events.ts`
- Modify: `packages/shared/src/index.ts` (re-export semua)
- Test: `packages/shared/src/schemas.test.ts`
- Delete: `packages/shared/src/smoke.test.ts`

**Interfaces:**
- Produces:
  - `WorkspaceCodeSchema` (normalisasi uppercase, `/^[A-Z0-9]{6}$/`), `ParticipantNameSchema` (trim, 1–32), `MessageContentSchema` (trim, 1–4000).
  - `TaskStatusSchema` (`'todo' | 'doing' | 'done'`), `OpenQuestionStatusSchema` (`'open' | 'resolved'`), `ItemSourceSchema` (`'ai' | 'manual'`).
  - Entitas: `WorkspaceSchema`, `ParticipantSchema`, `MessageSchema` (`id: string`, `role: 'user' | 'ai' | 'system'`), `TaskSchema`, `DecisionSchema`, `OpenQuestionSchema`, `WorkspaceItemsSchema` (`{ tasks, decisions, openQuestions }`).
  - Input manual: `TaskDraftSchema`, `TaskCreateInputSchema`, `TaskUpdateInputSchema`, `DecisionDraftSchema`, `DecisionCreateInputSchema`, `DecisionUpdateInputSchema`, `OpenQuestionDraftSchema`, `OpenQuestionCreateInputSchema`, `OpenQuestionUpdateInputSchema`.
  - AI summary: `SummaryResultSchema` berbentuk:
    `{ tasks: { create: TaskDraft[], update: ({ id: string } & Partial<TaskDraft>)[] }, decisions: { create: DecisionDraft[], update: ({ id: string } & Partial<DecisionDraft>)[] }, openQuestions: { create: OpenQuestionDraft[], update: ({ id: string } & Partial<OpenQuestionDraft>)[] } }`.
  - Helper: `AI_MENTION_REGEX = /(^|\s)@ai\b/i`.
  - Event types: `Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: string }`, `AiStatus = { processing: 'ask' | 'summarize' | null; pending: number }`, `ItemType = 'task' | 'decision' | 'openQuestion'`, `ClientToServerEvents`, `ServerToClientEvents`:
    - Client→Server: `message:send`, `ai:ask`, `summarize:request`, `item:create`, `item:update`, `item:delete` (semua memakai `ack`).
    - Server→Client: `message:new`, `presence:update`, `item:upserted`, `item:deleted`, `ai:status`, `ai:stream:start`, `ai:stream:chunk`, `ai:stream:end`.

- [ ] **Step 1: Tulis failing tests di `packages/shared/src/schemas.test.ts`**
  ```ts
  it("normalizes lowercase workspace code and rejects invalid codes", () => {
    expect(WorkspaceCodeSchema.parse("k7p2qx")).toBe("K7P2QX");
    expect(WorkspaceCodeSchema.safeParse("ABC").success).toBe(false);
    expect(WorkspaceCodeSchema.safeParse("ABC-12").success).toBe(false);
  });

  it("trims participant name and enforces 1..32 chars", () => {
    expect(ParticipantNameSchema.parse("  Budi  ")).toBe("Budi");
    expect(ParticipantNameSchema.safeParse("   ").success).toBe(false);
    expect(ParticipantNameSchema.safeParse("a".repeat(33)).success).toBe(false);
  });

  it("enforces message content 1..4000 chars", () => {
    expect(MessageContentSchema.safeParse("").success).toBe(false);
    expect(MessageContentSchema.safeParse("x".repeat(4001)).success).toBe(false);
  });

  it("validates SummaryResultSchema create/update shape and rejects bad status", () => {
    const valid = {
      tasks: { create: [{ title: "Rilis", description: "", assigneeName: "Budi", dueDate: null, status: "todo" }], update: [{ id: "u1", status: "doing" }] },
      decisions: { create: [], update: [] },
      openQuestions: { create: [{ question: "Kapan rilis?", context: "", status: "open", answer: null }], update: [] },
    };
    expect(SummaryResultSchema.safeParse(valid).success).toBe(true);
    expect(SummaryResultSchema.safeParse({ ...valid, tasks: { create: [{ title: "X", status: "invalid" }], update: [] } }).success).toBe(false);
  });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/shared test`
  Expected: FAIL (module/export belum ada).
- [ ] **Step 3: Implementasikan `schemas.ts`, `events.ts`, dan `index.ts`**
  Gunakan `z.infer` untuk semua tipe yang diekspor. Gunakan `TaskDraftSchema.partial().extend({ id: z.string().min(1) })` untuk item update pada `SummaryResultSchema`.
- [ ] **Step 4: Jalankan tes dan build**
  Run: `pnpm --filter @gcc/shared test && pnpm --filter @gcc/shared build`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add packages/shared
  git commit -m "feat(shared): add zod schemas and typed socket events"
  ```

---

### Task 3: Skema Database Drizzle, Migrasi & DB Client

**Files:**
- Create: `apps/server/src/env.ts`
- Create: `apps/server/src/db/schema.ts`
- Create: `apps/server/src/db/client.ts`
- Create: `apps/server/src/db/test-helpers.ts`
- Create: `apps/server/drizzle.config.ts`
- Create: `apps/server/drizzle/*` (hasil `drizzle-kit generate`)
- Test: `apps/server/src/db/schema.test.ts`

**Interfaces:**
- Produces:
  - `loadEnv()` di `env.ts` (parse env dengan Zod, default `PORT=3001`, `AI_MODEL='my-combo'`, `AI_TIMEOUT_MS=60000`).
  - `createDb(databaseUrl: string)` mengembalikan `{ db, pool }` (Drizzle instance dengan `schema`).
  - Tabel Drizzle di `schema.ts`: `workspaces`, `participants`, `messages` (`id` bigint identity), `tasks`, `decisions`, `openQuestions`—sesuai spec dengan `unique(workspaces.code)` dan `unique(participants.workspaceId, participants.name)`, plus `unique(participants.sessionToken)`.
  - `resetTestDb(db)` di `test-helpers.ts` untuk `TRUNCATE ... RESTART IDENTITY CASCADE`.

- [ ] **Step 1: Tulis `schema.ts`, `env.ts`, `client.ts`, dan `drizzle.config.ts`**
  Pastikan kolom item workspace semua memiliki: `id`, `workspaceId`, `source`, `editedByHuman`, `deletedAt`, `createdAt`, `updatedAt`. `tasks` memakai `assigneeParticipantId` (FK nullable ke `participants.id`, `onDelete: 'set null'`) dan `assigneeName` (text nullable).
- [ ] **Step 2: Generate migrasi Drizzle**
  Run: `pnpm --filter @gcc/server db:generate`
  Expected: file SQL migrasi tercipta di `apps/server/drizzle/`.
- [ ] **Step 3: Tulis failing integration test di `apps/server/src/db/schema.test.ts`**
  ```ts
  it("runs migrations and enforces unique workspace code and participant name per workspace", async () => {
    // migrate(db, ...) lalu insert workspace K7P2QX dua kali -> rejects unique violation
    // insert participant "Budi" dua kali di workspace yang sama -> rejects unique violation
    // insert participant "Budi" di workspace berbeda -> succeeds
  });
  ```
- [ ] **Step 4: Jalankan tes integrasi**
  Run: `pnpm --filter @gcc/server test src/db/schema.test.ts`
  Expected: PASS (database `gcc_test` sudah berjalan dari Task 1).
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server
  git commit -m "feat(server): add drizzle schema, migrations, and db client"
  ```

---

### Task 4: Workspace & Participant Service + REST

**Files:**
- Create: `apps/server/src/services/workspace.service.ts`
- Create: `apps/server/src/routes/workspace.routes.ts`
- Create: `apps/server/src/routes/session.routes.ts`
- Modify: `apps/server/src/app.ts`
- Test: `apps/server/src/routes/workspace.routes.test.ts`

**Interfaces:**
- Consumes: `db`, `WorkspaceCodeSchema`, `ParticipantNameSchema` (Task 2–3).
- Produces:
  - `createWorkspaceService(db)` dengan:
    - `createWorkspace(name: string): Promise<{ workspace, participant, sessionToken }>` (generate kode acak 6 char `[A-Z0-9]`, retry hingga 5× jika bentrok kode).
    - `joinWorkspace(code: string, name: string): Promise<{ workspace, participant, sessionToken }>` (404 jika kode tidak ada, 409 jika nama sudah dipakai).
    - `resumeSession(token: string): Promise<{ workspace, participant } | null>`.
  - REST:
    - `POST /api/workspaces` body `{ name }` → `201 { workspace, participant, sessionToken }`.
    - `POST /api/workspaces/:code/join` body `{ name }` → `200 { workspace, participant, sessionToken }`.
    - `GET /api/session` header `x-session-token` → `200 { workspace, participant }` atau `401`.
  - Middleware helper `requireSession(workspaceService)` untuk dipakai route REST berikutnya.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/routes/workspace.routes.test.ts`**
  ```ts
  it("creates workspace and joins creator as first participant", async () => { /* 201, code /^[A-Z0-9]{6}$/, trimmed name */ });
  it("normalizes lowercase code when joining", async () => { /* join dengan code.toLowerCase() -> 200 */ });
  it("returns 404 when workspace code does not exist", async () => { /* 404 */ });
  it("returns 409 when participant name already exists in workspace", async () => { /* 409 */ });
  it("resumes session with valid token and returns 401 for invalid/missing token", async () => { /* 200 vs 401 */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/routes/workspace.routes.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan service, routes, dan pasang di `createApp({ db })`**
  Gunakan `crypto.randomBytes` untuk kode dan `crypto.randomUUID()` untuk `sessionToken`. Petakan error domain (`NotFoundError` → 404, `ConflictError` → 409, `ZodError` → 400).
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/routes/workspace.routes.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server
  git commit -m "feat(server): add workspace/participant service and session REST routes"
  ```

---

### Task 5: Messages Service, Paginasi & Socket Dasar + Presence

**Files:**
- Create: `apps/server/src/services/message.service.ts`
- Create: `apps/server/src/routes/message.routes.ts`
- Create: `apps/server/src/socket/presence.ts`
- Create: `apps/server/src/socket/register.ts`
- Modify: `apps/server/src/app.ts`, `apps/server/src/index.ts`
- Test: `apps/server/src/socket/messaging.test.ts`

**Interfaces:**
- Consumes: `workspaceService` (Task 4), `MessageContentSchema`, event types (Task 2).
- Produces:
  - `createMessageService(db)`:
    - `createMessage({ workspaceId, participantId, role, content }): Promise<Message>` (id sebagai `string`).
    - `listMessages(workspaceId, { before?: string; limit?: number }): Promise<{ messages: Message[]; hasMore: boolean }>` (default `limit = 50`, urut naik lama→baru untuk UI).
    - `listRecentMessages(workspaceId, limit = 30): Promise<Message[]>`.
    - `listUnsummarizedMessages(workspaceId, afterId: string | null, limit = 200): Promise<Message[]>` (200 pesan **terlama** setelah `afterId`, `role` `'user' | 'ai'`).
  - `PresenceTracker`: `add(workspaceId, participant, socketId)`, `remove(socketId)`, `list(workspaceId): Participant[]` (dedup per `participant.id`).
  - REST: `GET /api/workspaces/:code/messages?before=&limit=` (terproteksi `requireSession`, pastikan peserta milik workspace tersebut).
  - Socket auth: `handshake.auth.sessionToken` → jika tidak valid tolak koneksi (`next(new Error('Unauthorized'))`). Saat connect, join room `workspace:${workspace.id}` dan broadcast `presence:update`.
  - Event `message:send`: validasi `MessageContentSchema`, simpan ke DB, broadcast `message:new`, ack `{ ok: true, message }`.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/socket/messaging.test.ts`**
  ```ts
  it("broadcasts message:send to two clients in the same workspace", async () => { /* both receive message:new */ });
  it("rejects empty or >4000 char message via ack", async () => { /* ack.ok === false */ });
  it("deduplicates presence for same participant across two tabs and updates on disconnect", async () => { /* 1 entry while 2 sockets open, 1 still after 1 closes, 0 after both close */ });
  it("paginates older messages using before cursor", async () => { /* insert 55 msgs -> first page 50 hasMore:true, second page with before=first.id returns 5 hasMore:false */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/socket/messaging.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `message.service.ts`, `message.routes.ts`, `presence.ts`, dan `register.ts`**
  Jangan lupa `listMessages` mengembalikan urutan kronologis (`asc`) setelah mengambil `limit + 1` baris terbaru secara `desc` agar `hasMore` akurat.
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/socket/messaging.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server
  git commit -m "feat(server): add message pagination, socket auth, messaging, and presence"
  ```

---

### Task 6: Workspace Items CRUD (REST + Socket)

**Files:**
- Create: `apps/server/src/services/item.service.ts`
- Create: `apps/server/src/routes/item.routes.ts`
- Modify: `apps/server/src/socket/register.ts`, `apps/server/src/app.ts`
- Test: `apps/server/src/socket/items.test.ts`

**Interfaces:**
- Consumes: `db`, item schemas (Task 2–3), socket server (Task 5).
- Produces:
  - `createItemService(db)`:
    - `listActiveItems(workspaceId): Promise<WorkspaceItems>` (`deletedAt IS NULL`).
    - `listDeletedItems(workspaceId): Promise<WorkspaceItems>` (`deletedAt IS NOT NULL`).
    - `createManualItem(workspaceId, itemType, input)` → `source: 'manual'`, `editedByHuman: false`.
    - `updateManualItem(workspaceId, itemType, id, patch)` → selalu set `editedByHuman: true`, `updatedAt: new Date()`. Return `null` jika tidak ditemukan atau sudah dihapus.
    - `softDeleteItem(workspaceId, itemType, id)` → set `deletedAt: new Date()`.
  - REST: `GET /api/workspaces/:code/items` (hanya item aktif).
  - Socket: `item:create`, `item:update`, `item:delete` → validasi Zod, simpan, broadcast `item:upserted` / `item:deleted`, ack.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/socket/items.test.ts`**
  ```ts
  it("creates manual item with source=manual and broadcasts item:upserted", async () => { /* ... */ });
  it("sets editedByHuman=true when an AI item is edited manually", async () => { /* ... */ });
  it("soft deletes item so GET /items excludes it and broadcasts item:deleted", async () => { /* ... */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/socket/items.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `item.service.ts`, `item.routes.ts`, dan handler socket di `register.ts`**
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/socket/items.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server
  git commit -m "feat(server): add workspace items CRUD with soft delete and human edit tracking"
  ```

---

### Task 7: AI Queue (FIFO per Workspace + Dedup + Timeout)

**Files:**
- Create: `apps/server/src/ai/queue.ts`
- Test: `apps/server/src/ai/queue.test.ts`

**Interfaces:**
- Produces:
  - `export class AiQueue` dengan constructor `({ timeoutMs, onStatus }: { timeoutMs: number; onStatus: (workspaceId: string, status: AiStatus) => void })`:
    - `enqueue(workspaceId: string, job: { kind: 'ask' | 'summarize'; run: (signal: AbortSignal) => Promise<void> }): boolean` (return `false` jika `kind === 'summarize'` dan sudah ada `summarize` yang sedang berjalan atau antre di workspace tersebut).
    - `getStatus(workspaceId: string): AiStatus`.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/ai/queue.test.ts`**
  ```ts
  it("processes jobs strictly FIFO per workspace and emits status updates", async () => { /* order [1, 2, 3] */ });
  it("runs jobs in different workspaces independently", async () => { /* concurrent */ });
  it("deduplicates concurrent summarize requests for the same workspace", async () => { /* 2nd returns false */ });
  it("continues queue after a job throws or times out", async () => { /* fake timers for timeout, next job still runs */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/ai/queue.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `AiQueue`**
  Gunakan `AbortController` + `setTimeout` untuk membatalkan job yang melewati `timeoutMs`. Pastikan `finally` selalu membersihkan status dan memicu job berikutnya.
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/ai/queue.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server/src/ai/queue.ts apps/server/src/ai/queue.test.ts
  git commit -m "feat(server): add per-workspace FIFO AI queue with dedup and timeout"
  ```

---

### Task 8: Klien AI, Prompt & Ekstraksi JSON + Retry

**Files:**
- Create: `apps/server/src/ai/client.ts`
- Create: `apps/server/src/ai/extract-json.ts`
- Create: `apps/server/src/ai/prompts.ts`
- Test: `apps/server/src/ai/extract-json.test.ts`

**Interfaces:**
- Consumes: `SummaryResultSchema`, `WorkspaceItems`, `Message` (Task 2), `Env` (Task 3).
- Produces:
  - `createAiModel(env)` memakai `createOpenAICompatible({ name: '9router', baseURL: env.AI_BASE_URL, apiKey: env.AI_API_KEY })(env.AI_MODEL)`.
  - `extractJson(text: string): unknown` (mampu mengambil isi dari pagar ```` ```json ... ``` ```` atau ```` ``` ... ``` ````, maupun substring objek JSON `{ ... }` pertama hingga terakhir yang valid).
  - `runSummarizeModel(deps: { generateText: (args: { system: string; prompt: string; abortSignal?: AbortSignal }) => Promise<{ text: string }> }, input: { system: string; prompt: string; abortSignal?: AbortSignal }): Promise<SummaryResult>` — retry 1× dengan melampirkan pesan error parse/Zod jika percobaan pertama gagal.
  - `buildAskPrompt(messages, items)` dan `buildSummarizePrompt(messages, activeItems, deletedItems, participants)`.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/ai/extract-json.test.ts`**
  ```ts
  it("extracts JSON from raw text, ```json fence, and surrounding prose", () => { /* ... */ });
  it("retries once with validation error feedback and succeeds on second try", async () => { /* mock returns invalid text then valid JSON; called twice, 2nd prompt contains error */ });
  it("throws when both attempts return invalid JSON or fail Zod validation", async () => { /* rejects */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/ai/extract-json.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `client.ts`, `extract-json.ts`, dan `prompts.ts`**
  Di `prompts.ts`, sertakan contoh struktur JSON lengkap untuk `SummaryResultSchema` dan instruksi tegas "balas hanya JSON". Untuk item terhapus, sertakan daftar judul/isi dengan label "JANGAN dibuat ulang".
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/ai/extract-json.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server/src/ai/client.ts apps/server/src/ai/extract-json.ts apps/server/src/ai/prompts.ts apps/server/src/ai/extract-json.test.ts
  git commit -m "feat(server): add 9router AI client, JSON extractor, prompts, and retry logic"
  ```

---

### Task 9: Aturan Merge Rangkuman & `applySummary`

**Files:**
- Create: `apps/server/src/ai/merge.ts`
- Test: `apps/server/src/ai/merge.test.ts`

**Interfaces:**
- Consumes: `SummaryResult`, `WorkspaceItems`, `Participant` (Task 2), `db` (Task 3).
- Produces:
  - `planMerge(existingActive: WorkspaceItems, deleted: WorkspaceItems, result: SummaryResult, participants: Participant[])`: fungsi murni mengembalikan `{ creates, updates, skipped }` per jenis item.
    - Aturan update: hanya untuk item di `existingActive` dengan `source === 'ai' && !editedByHuman`. ID tidak dikenal atau item sudah dihapus → masuk `skipped`.
    - Aturan create: jika teks utama (`title` / `content` / `question`) yang dinormalisasi (`trim().toLowerCase().replace(/\s+/g, ' ')`) sama dengan salah satu item di `deleted` → masuk `skipped`.
    - Assignee Task: cocokkan `assigneeName` secara case-insensitive terhadap `participants`; jika cocok isi keduanya (`assigneeParticipantId` + `assigneeName`), jika tidak isi `assigneeName` saja dan `assigneeParticipantId: null`.
  - `applySummary(db, workspaceId, lastMessageId, plan): Promise<{ upserted: Array<{ itemType: ItemType; item: unknown }> }>` dalam satu transaksi DB, sekaligus memperbarui `workspaces.lastSummarizedMessageId`.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/ai/merge.test.ts`**
  ```ts
  it("allows updating untouched AI items", () => { /* ... */ });
  it("skips updates to manual items or AI items edited by human", () => { /* ... */ });
  it("skips updates to unknown or deleted ids", () => { /* ... */ });
  it("skips creates matching deleted items (case/whitespace insensitive)", () => { /* ... */ });
  it("matches task assignee case-insensitively to participants", () => { /* ... */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/ai/merge.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `planMerge` dan `applySummary` di `apps/server/src/ai/merge.ts`**
- [ ] **Step 4: Jalankan tes**
  Run: `pnpm --filter @gcc/server test src/ai/merge.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server/src/ai/merge.ts apps/server/src/ai/merge.test.ts
  git commit -m "feat(server): add summary merge rules and transactional apply"
  ```

---

### Task 10: Alur AI End-to-End di Server (Orchestrator + Socket)

**Files:**
- Create: `apps/server/src/ai/orchestrator.ts`
- Modify: `apps/server/src/socket/register.ts`, `apps/server/src/index.ts`
- Test: `apps/server/src/ai/orchestrator.test.ts`

**Interfaces:**
- Consumes: `AiQueue` (Task 7), `runSummarizeModel` & prompts (Task 8), `planMerge` & `applySummary` (Task 9), services (Task 4–6).
- Produces:
  - `createAiOrchestrator({ db, io, queue, aiDeps, services })`:
    - `enqueueAsk(workspaceId, triggerMessage?: Message): boolean` — streaming dengan `streamText`, emit `ai:stream:start` → `ai:stream:chunk` → `ai:stream:end`, simpan pesan `role: 'ai'`. Jika error/timeout, kirim pesan sistem error ke chat dan `ai:stream:end` jika stream sudah dimulai.
    - `enqueueSummarize(workspaceId): boolean` — dedup lewat `AiQueue`. Jika `listUnsummarizedMessages` kosong → kirim pesan sistem `"Tidak ada pesan baru untuk dirangkum"` **tanpa** memanggil AI. Jika ada, jalankan `runSummarizeModel` → `planMerge` → `applySummary` → broadcast `item:upserted` untuk setiap perubahan. Jika gagal validasi/timeout → kirim pesan sistem error.
  - Socket wiring di `register.ts`:
    - Deteksi `AI_MENTION_REGEX` pada `message:send` otomatis memanggil `enqueueAsk`.
    - Handler `ai:ask`: jika input berisi teks, simpan sebagai pesan user berprefix `@ai ` lalu antrekan ask; jika kosong, antrekan ask tanpa membuat pesan user.
    - Handler `summarize:request`: ack `{ ok: true, queued }`.
    - Saat client baru connect & join room, langsung emit `ai:status` terkini ke socket tersebut.

- [ ] **Step 1: Tulis failing tests di `apps/server/src/ai/orchestrator.test.ts`**
  ```ts
  it("streams @ai response chunks and persists final AI message", async () => { /* mock streamText yields 2 deltas -> emits start/chunk/end & DB has role='ai' */ });
  it("skips AI call and posts system message when no new messages to summarize", async () => { /* generateText not called, system message emitted */ });
  it("posts system error message and keeps queue running when summarize fails twice", async () => { /* ... */ });
  it("sends current ai:status immediately when a new client joins", async () => { /* ... */ });
  it("deduplicates summarize:request while one is already queued/running", async () => { /* 2nd ack queued:false */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/server test src/ai/orchestrator.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `orchestrator.ts` dan hubungkan ke `register.ts` serta `index.ts`**
- [ ] **Step 4: Jalankan seluruh tes server**
  Run: `pnpm --filter @gcc/server test`
  Expected: semua tes server PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/server
  git commit -m "feat(server): wire end-to-end AI ask streaming and summarize flows"
  ```

---

### Task 11: Web — Landing Page, Sesi & Koneksi Socket

**Files:**
- Create: `apps/web/src/lib/session.ts`
- Create: `apps/web/src/lib/api.ts`
- Create: `apps/web/src/lib/socket.ts`
- Create: `apps/web/src/components/LandingPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Test: `apps/web/src/lib/session.test.ts`

**Interfaces:**
- Consumes: REST endpoints (Task 4–6), event types `ClientToServerEvents` / `ServerToClientEvents` (Task 2).
- Produces:
  - `loadSessionToken()`, `saveSessionToken(token)`, `clearSessionToken()` (key `localStorage`: `'gcc:sessionToken'`).
  - `api` helper (`createWorkspace`, `joinWorkspace`, `resumeSession`, `getMessages`, `getItems`).
  - `createTypedSocket(sessionToken)` mengembalikan `Socket<ServerToClientEvents, ClientToServerEvents>`.
  - `LandingPage`: form "Buat workspace" (input nama) dan "Gabung" (input kode + nama), tampilkan error dari server.
  - `App.tsx`: saat mount, jika ada token → panggil `GET /api/session`; jika 401 → hapus token dan tampilkan `LandingPage`.

- [ ] **Step 1: Tulis failing tests di `apps/web/src/lib/session.test.ts`**
  ```ts
  it("saves, loads, and clears sessionToken from localStorage", () => { /* ... */ });
  it("returns null when storage is empty", () => { /* ... */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/web test src/lib/session.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `session.ts`, `api.ts`, `socket.ts`, `LandingPage.tsx`, dan alur sesi di `App.tsx`**
- [ ] **Step 4: Jalankan tes & build web**
  Run: `pnpm --filter @gcc/web test && pnpm --filter @gcc/web build`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/web
  git commit -m "feat(web): add landing page, session persistence, and typed socket client"
  ```

---

### Task 12: Web — Panel Chat, Streaming AI, Antrean & Presence

**Files:**
- Create: `apps/web/src/state/chat-reducer.ts`
- Create: `apps/web/src/components/ChatPanel.tsx`
- Create: `apps/web/src/components/WorkspaceRoom.tsx` (layout dua panel)
- Modify: `apps/web/src/App.tsx`
- Test: `apps/web/src/state/chat-reducer.test.ts`

**Interfaces:**
- Consumes: `Message`, `Participant`, `AiStatus` (Task 2), `api.getMessages`, typed socket (Task 11).
- Produces:
  - `chatReducer(state, action)` menangani `history_loaded`, `older_prepended` (dedup berdasarkan `id`), `message_received`, `stream_started`, `stream_chunk`, `stream_ended` (hapus stream buffer & masukkan pesan final).
  - `ChatPanel`: header kode workspace + daftar online, daftar pesan dengan tombol/scroll-atas untuk muat lebih lama, gelembung streaming AI, indikator antrean (`"AI sedang memproses… (N dalam antrean)"`), input + kirim + tombol **"Ask @ai"** (sesuai spec: jika ada teks → prefix `@ai `; jika kosong → `ai:ask` tanpa pesan user).

- [ ] **Step 1: Tulis failing tests di `apps/web/src/state/chat-reducer.test.ts`**
  ```ts
  it("appends incoming message and ignores duplicates by id", () => { /* ... */ });
  it("prepends older messages in chronological order without duplicates", () => { /* ... */ });
  it("accumulates stream chunks and replaces buffer with final message on end", () => { /* ... */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/web test src/state/chat-reducer.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `chat-reducer.ts`, `ChatPanel.tsx`, dan `WorkspaceRoom.tsx`**
- [ ] **Step 4: Jalankan tes & build web**
  Run: `pnpm --filter @gcc/web test && pnpm --filter @gcc/web build`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/web
  git commit -m "feat(web): add chat panel with pagination, AI streaming, queue status, and presence"
  ```

---

### Task 13: Web — Panel Workspace (Task, Decision, Open Question)

**Files:**
- Create: `apps/web/src/state/items-reducer.ts`
- Create: `apps/web/src/components/WorkspacePanel.tsx`
- Create: `apps/web/src/components/ItemDialog.tsx`
- Modify: `apps/web/src/components/WorkspaceRoom.tsx`
- Test: `apps/web/src/state/items-reducer.test.ts`

**Interfaces:**
- Consumes: `WorkspaceItems`, `ItemType` (Task 2), `api.getItems`, typed socket (Task 11), `aiStatus` (Task 12).
- Produces:
  - `itemsReducer(state, action)` menangani `items_loaded`, `item_upserted` (insert atau replace berdasarkan `id`), `item_deleted`.
  - `WorkspacePanel`: tab Task / Decision / Open Question, badge sumber (`AI` / `Manual`, tambah penanda jika `editedByHuman`), tombol tambah/edit/hapus, tombol **"✨ Rangkum ke workspace"** yang dinonaktifkan saat `aiStatus.processing === 'summarize'` atau request summarize lokal sedang berjalan.
  - `ItemDialog`: form tambah/edit sesuai field di spec (untuk Task, assignee bisa pilih peserta atau teks bebas).

- [ ] **Step 1: Tulis failing tests di `apps/web/src/state/items-reducer.test.ts`**
  ```ts
  it("inserts new item and updates existing item on item_upserted", () => { /* ... */ });
  it("removes item on item_deleted", () => { /* ... */ });
  ```
- [ ] **Step 2: Jalankan tes dan pastikan gagal**
  Run: `pnpm --filter @gcc/web test src/state/items-reducer.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implementasikan `items-reducer.ts`, `ItemDialog.tsx`, dan `WorkspacePanel.tsx`, lalu pasang di `WorkspaceRoom.tsx`**
- [ ] **Step 4: Jalankan tes & build web**
  Run: `pnpm --filter @gcc/web test && pnpm --filter @gcc/web build`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/web
  git commit -m "feat(web): add workspace panel for tasks, decisions, open questions, and summarize button"
  ```

---

### Task 14: Dokumentasi Cara Menjalankan & Verifikasi Manual End-to-End

**Files:**
- Modify: `README.md` (tambahkan bagian *Cara Menjalankan* lokal: env, docker compose, migrasi, `pnpm dev`, `pnpm -r test`).

- [ ] **Step 1: Perbarui `README.md` dengan panduan lokal lengkap**
  Cantumkan variabel `.env` (`DATABASE_URL`, `TEST_DATABASE_URL`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL=my-combo`, `AI_TIMEOUT_MS=60000`, `PORT=3001`), perintah `docker compose up -d db`, `pnpm install`, `pnpm --filter @gcc/server db:migrate`, dan `pnpm dev`.
- [ ] **Step 2: Jalankan seluruh suite tes & build**
  Run: `pnpm -r test && pnpm -r build`
  Expected: semua paket PASS dan build sukses.
- [ ] **Step 3: Verifikasi manual dua tab browser**
  - Buat workspace di tab 1, gabung di tab 2 dengan kode yang sama.
  - Kirim pesan real-time antar tab, cek presence (buka tab 3 dengan sesi tab 1 → presence tetap 2 orang).
  - Kirim `@ai` dan cek balasan streaming muncul di kedua tab.
  - Klik **"✨ Rangkum ke workspace"**, pastikan Task/Decision/Open Question muncul berlabel `AI`.
  - Edit satu item AI secara manual, lalu rangkum ulang setelah pesan baru → item tersebut tidak tertimpa.
  - Hapus satu item AI, lalu rangkum ulang → item tersebut tidak muncul kembali.
  - Klik rangkum ulang saat tidak ada pesan baru → muncul pesan sistem `"Tidak ada pesan baru untuk dirangkum"`.
- [ ] **Step 4: Commit**
  ```bash
  git add README.md
  git commit -m "docs: add local setup and manual verification guide"
  ```

---

## Self-Review

- **Cakupan spec:** Semua bagian spec tercakup—buat/gabung kode 6 char + rejoin localStorage (Task 4, 11), chat real-time & paginasi 50 pesan (Task 5, 12), presence dedup multi-tab (Task 5, 12), item Task/Decision/OpenQuestion dengan soft delete & `editedByHuman` (Task 3, 6, 13), AI `@ai` streaming & tombol Ask @ai (Task 8, 10, 12), rangkum on-demand via `generateText` + Zod + retry 1× + cursor 200 pesan terlama (Task 5, 8, 9, 10), aturan merge anti-timpa & anti-hidupkan-ulang (Task 9), antrean FIFO per workspace + dedup + timeout (Task 7, 10).
- **Konsistensi nama/tipe:** `WorkspaceCodeSchema`, `ParticipantNameSchema`, `MessageContentSchema`, `SummaryResultSchema`, `AI_MENTION_REGEX`, `AiStatus`, `ClientToServerEvents`, `ServerToClientEvents`, nama event socket (`message:send`, `ai:ask`, `summarize:request`, `item:create/update/delete`, `message:new`, `presence:update`, `item:upserted/deleted`, `ai:status`, `ai:stream:start/chunk/end`) konsisten lintas Task 2–13.
- **Review Focus:** Kelima skenario masing-masing sudah memiliki tes eksplisit di Task 5, 7, 8, 9, 10, dan 11.
- **Proporsi:** Rencana ringkas, fokus pada batas antarmuka, keputusan yang tidak boleh ditebak, dan assertion tes—tanpa menyalin isi implementasi penuh.
