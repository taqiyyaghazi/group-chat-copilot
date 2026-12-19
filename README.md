# Group Chat Copilot

aplikasi chat real-time untuk ruang diskusi dengan fitur workspace bersama yang terstruktur menjadi task, decision, dan open question. Workspace dapat dilakukan perubahan secara manual ataupun dilakukan oleh AI

## User Stories
- Sebagai peserta rapat saya ingin dapat bergabung kedalam workspace dengan cara memasukan kode workspace dan nama tanpa harus login agar dapat berpartisipasi dalam rapat
- Sebagai peserta didalam grup chat, saya ingin mengirim pesan atau menerima pesan secara real-time agar dapat berdiskusi dengan peserta lainnya
- Sebagai peserta diskusi, saya ingin memanggil AI lewat command @ai atau dari  button "Ask @ai" agar AI dapat berpartisipasi dalam diskusi dengan memberikan respons terhadap pesan yang dikirim
- Sebagai peserta di dalam grup chat, saya ingin AI otomatis mengubah hasil diskusi menjadi Task, Decision, dan Open Question berdasarkan konteks diskusi
- Sebagai peserta di dalam ruang diskusi, saya ingin dapat melihat task yang sudah dibuat dan mengedit informasi task tersebut
- Sebagai peserta di dalam ruang diskusi, saya ingin dapat melihat decision yang sudah dibuat dan mengedit informasi decision tersebut
- Sebagai peserta di dalam ruang diskusi, saya ingin dapat melihat open question yang sudah dibuat dan mengedit informasi open question tersebut
- Sebagai peserta di dalam grup, saya ingin dapat melihat riwayat diskusi yang sudah dibuat
- Sebagai peserta di dalam grup, saya sistem dapat menangani panggilan @ai yang datang bersamaan dengan cata mengantrikannya

## Tech Stack
- Frontend: React Vite (Typescript), Tailwind CSS, Shadcn UI
- Backend: Node.js, Express, Socket.io, PostgreSQL dijalankan di Docker Compose, Drizzle ORM
- AI: Vercel AI SDK, Zod untuk validasi result AI sebelum di simpan ke database
- AI Gateway: 9 Router

## Cara Menjalankan (Lokal)

1. **Salin konfigurasi environment**
   ```bash
   cp .env.example .env
   ```
   Sesuaikan `AI_BASE_URL`, `AI_API_KEY`, dan `AI_MODEL` (default `my-combo`) dengan instance 9Router kamu.

2. **Install dependensi & jalankan PostgreSQL**
   ```bash
   pnpm install
   docker compose up -d db
   ```

3. **Jalankan migrasi database**
   ```bash
   pnpm --filter @gcc/server db:migrate
   ```

4. **Jalankan server & web secara bersamaan**
   ```bash
   pnpm dev
   ```
   - Web (Vite): `http://localhost:5173`
   - Server (Express + Socket.io): `http://localhost:3001`

5. **Jalankan seluruh tes & build**
   ```bash
   pnpm test
   pnpm build
   ```

## Daftar Verifikasi Manual
- Buka dua tab browser: buat workspace di tab 1, lalu gabung di tab 2 dengan kode yang sama.
- Kirim pesan real-time antar tab; buka tab 3 dengan sesi tab 1 (presence tetap 2 orang).
- Kirim `@ai ...` atau klik **Ask @ai**, pastikan balasan streaming muncul di kedua tab.
- Klik **✨ Rangkum ke workspace**, pastikan Task/Decision/Open Question muncul berlabel `AI`.
- Edit satu item AI secara manual, lalu rangkum ulang setelah pesan baru → item tersebut tidak tertimpa.
- Hapus satu item AI, lalu rangkum ulang → item tersebut tidak muncul kembali.
- Klik rangkum ulang saat tidak ada pesan baru → muncul pesan sistem `"Tidak ada pesan baru untuk dirangkum"`.
