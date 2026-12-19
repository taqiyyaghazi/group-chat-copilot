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
