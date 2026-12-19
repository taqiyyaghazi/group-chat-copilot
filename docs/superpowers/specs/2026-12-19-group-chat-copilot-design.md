# Group Chat Copilot — Desain

## Tujuan & alasan
Prototype MVP yang dijalankan di lokal: ruang diskusi chat real-time untuk rapat, dengan workspace bersama berisi Task, Decision, dan Open Question. Isi workspace bisa diedit manual atau diisi AI saat diminta. Fokusnya semua user story di README berfungsi dengan rapi. Keamanan, autentikasi, dan skala ditunda.

## Goals
- Buat/gabung workspace dengan kode + nama, tanpa login.
- Chat real-time dengan riwayat tersimpan.
- `@ai` / tombol "Ask @ai": AI membalas di chat (streaming).
- Tombol "Rangkum ke workspace": AI mengekstrak Task, Decision, dan Open Question dari diskusi.
- Lihat/tambah/edit/hapus item workspace secara real-time.
- Antrean untuk panggilan AI yang datang bersamaan.

## Non-goals
Autentikasi/akun, deploy ke produksi, skala multi-instance, Redis, ekstraksi otomatis di latar belakang, kunci edit/kolaborasi tingkat karakter, notifikasi, upload file.

## Anti-goals
- AI menimpa item yang sudah diedit manusia.
- AI menghidupkan lagi item yang sudah dihapus.
- Hasil AI yang tidak valid masuk ke database.
- Panggilan AI terjadi tanpa diminta pengguna (pemborosan).

## Constraints / Stack (keputusan pengguna)
Frontend React + Vite (TypeScript), Tailwind, shadcn/ui. Backend Node.js, Express, Socket.io, PostgreSQL via Docker Compose, Drizzle ORM. AI: Vercel AI SDK (`@ai-sdk/openai-compatible` lewat `createOpenAICompatible`), Zod. AI gateway: 9Router (endpoint kompatibel OpenAI; `AI_BASE_URL`, `AI_API_KEY`, dan `AI_MODEL` diatur di `.env`, default `AI_MODEL=my-combo`).

Model yang dipakai adalah combo 9Router **`my-combo`** dengan urutan fallback: `oc/deepseek-v4.1-flash-free`, `oc/flint-v1.1-free`, `nvidia/nvidia/nemotron-3.5-lightning-30...`, `oc/nemotron-3.5-super-vl-free`, `oc/muse-ember-1.1-free`. Karena model yang menjawab bisa berganti-ganti dan kapabilitasnya (`json_schema`, tool calling, `response_format`) tidak seragam, integrasi AI tidak boleh bergantung pada structured output native.

## Approaches (struktur proyek)
- **A. Monorepo pnpm workspaces** (`apps/web`, `apps/server`, `packages/shared`). **DIPILIH**: skema Zod dan tipe event socket ditulis sekali dan dipakai di AI, server, dan client.
- **B. Folder `client/` + `server/` terpisah**: lebih cepat dimulai, tetapi tipe/skema terduplikasi dan cepat tidak sinkron.
- **C. Satu paket, Express menyajikan build Vite**: dependensi tercampur, DX dev lebih ribet, manfaatnya kecil untuk aplikasi lokal.

Untuk pemicu AI: dipilih "hanya saat diminta" untuk menghemat panggilan. Opsi yang ditolak: ekstraksi otomatis saat diskusi jeda (lebih mahal, rawan bentrok dengan editan) dan ekstraksi di setiap `@ai` (mencampur dua tugas).

## Struktur
```
apps/web/  apps/server/  packages/shared/  docker-compose.yml  pnpm-workspace.yaml  .env.example
```

## Identitas & workspace
- Halaman awal: "Buat workspace" meminta nama pembuat, menghasilkan kode acak 6 karakter (huruf besar + angka, misalnya `K7P2QX`), dan langsung menggabungkannya sebagai peserta pertama dalam satu langkah *(keputusan builder/asisten)*. "Gabung" meminta kode + nama.
- Kode yang tidak ada ditolak. Nama harus unik di dalam satu workspace; jika `localStorage` kosong dan nama sudah terpakai, server menolak duplikat dengan pesan error jelas (tanpa alur pemulihan/reclaim untuk MVP) *(keputusan builder/asisten)*.
- Saat join, server membuat `participantId`/`sessionId` yang disimpan di `localStorage`. Setelah refresh, peserta tetap orang yang sama (rejoin otomatis).
- Daftar peserta online (presence) ditampilkan.

## Model data (Postgres/Drizzle)
- `workspaces`: `id`, `code` (unik), `createdAt`, `lastSummarizedMessageId` (nullable).
- `participants`: `id`, `workspaceId`, `name` (unik per workspace), `sessionToken`, `createdAt`.
- `messages`: `id`, `workspaceId`, `participantId` (nullable untuk AI), `role` (`'user' | 'ai' | 'system'`), `content`, `createdAt`.
- `tasks`: `title`, `description`, `assigneeParticipantId` (FK nullable ke `participants.id`), `assigneeName` (teks nullable — diisi teks bebas jika tidak cocok dengan peserta, atau diisi keduanya jika nama cocok secara *case-insensitive*) *(keputusan builder/asisten)*, `dueDate` (nullable), `status` (`todo`/`doing`/`done`).
- `decisions`: `content`, `rationale`, `decidedBy` (teks).
- `openQuestions`: `question`, `context`, `status` (`open`/`resolved`), `answer` (nullable).
- Semua item punya kolom: `id`, `workspaceId`, `source` (`'ai' | 'manual'`), `editedByHuman` (boolean), `deletedAt` (soft delete), `createdAt`, `updatedAt`.

## Alur komunikasi
- **REST**: POST buat workspace; POST gabung; GET riwayat pesan bertahap (50 terakhir, pesan lebih lama dimuat saat gulir ke atas); GET isi workspace awal.
- **Socket.io** (room per workspace): kirim/terima pesan, tambah/edit/hapus item (broadcast ke semua), status antrean AI, presence, potongan streaming balasan AI.
- **Edit bersamaan**: perubahan terakhir yang dipakai (*last-write-wins*).

## AI
- **Tanya AI**: dipicu pesan yang mengandung `@ai` atau tombol "Ask @ai". Jika input berisi teks, tombol "Ask @ai" mengirimnya sebagai pesan user baru dengan prefix `@ai `; jika input kosong, tombol memicu AI menanggapi konteks terbaru tanpa membuat pesan user baru *(keputusan builder/asisten)*. Konteksnya pesan-pesan terbaru plus ringkasan isi workspace. Balasan di-stream dengan `streamText` biasa lewat socket, lalu disimpan sebagai pesan `role: 'ai'`.
- **Rangkum ke workspace**: tombol terpisah. Input: **200 pesan terlama** sejak `lastSummarizedMessageId` (agar tidak ada diskusi yang terlewat; cursor maju ke pesan terakhir di batch tersebut) *(keputusan builder/asisten)*, mencakup `role: 'user'` dan `'ai'` (dengan penanda `[AI]`), sedangkan `role: 'system'` dikecualikan *(keputusan builder/asisten)*, plus item workspace saat ini. Karena `my-combo` berisi model dengan kapabilitas tidak seragam, **jangan pakai `generateObject`** mode `json_schema`/`tool`: pakai `generateText` dengan prompt yang menyertakan bentuk JSON yang diminta (diturunkan dari skema Zod di `packages/shared`) dan instruksi "balas hanya JSON". Server mengekstrak blok JSON dari teks (menangani pembungkus ```` ```json ````), lalu `JSON.parse`, lalu `schema.safeParse`. Jika gagal, ulangi sekali dengan pesan error validasi dilampirkan *(keputusan asisten)*.
  - Server menerapkan aturan: pembaruan hanya untuk item `source='ai' && !editedByHuman` && belum dihapus. Item yang dihapus tidak boleh dibuat ulang (item terhapus ikut dikirim ke AI sebagai "jangan dibuat ulang").
  - Jika setelah percobaan ulang hasil masih tidak valid menurut Zod, tidak ada yang disimpan dan muncul pesan sistem error di chat.
  - Setelah berhasil, `lastSummarizedMessageId` diperbarui.
- **Timeout AI**: setiap panggilan AI diberi timeout (misalnya 60 detik; angka pastinya diserahkan ke builder) supaya antrean tidak macet jika salah satu model menggantung *(keputusan asisten)*.
- Item yang diedit peserta langsung ditandai `editedByHuman=true` **per item** (mengunci seluruh field item tersebut dari pembaruan AI berikutnya, sesuai kesepakatan). Label "AI"/"manual" tampil di UI.
- **Antrean**: satu antrean FIFO in-memory per workspace, diproses satu per satu. Statusnya (memproses + jumlah antrean) di-broadcast ke semua peserta. Permintaan "Rangkum ke workspace" ganda saat masih ada yang antre/berjalan di-dedup (tombol dinonaktifkan di UI dan duplikat diabaikan server) *(keputusan builder/asisten)*.

## UI
Dua panel: kiri chat (pesan, input, tombol Ask @ai, indikator antrean AI, daftar online); kanan workspace dengan tab Task / Decision / Open Question, form tambah/edit, hapus, label sumber, tombol "✨ Rangkum ke workspace".

## Diserahkan ke builder
Detail visual shadcn, pemilihan komponen, struktur folder internal tiap app, isi prompt AI, cara migrasi Drizzle, port, script dev, angka pasti timeout AI, dan strategi testing (disarankan test untuk aturan merge AI dan antrean).
