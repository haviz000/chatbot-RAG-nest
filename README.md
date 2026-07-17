# AI Document Chat — Backend

Backend NestJS untuk aplikasi RAG chatbot: upload dokumen, chunking + embedding otomatis, lalu chat tanya-jawab berdasarkan isi dokumen (pgvector + DeepSeek).

## Stack
- NestJS + TypeScript
- Prisma ORM + PostgreSQL (extension `pgvector`)
- JWT auth (passport-jwt)
- DeepSeek API (chat completion + embedding)

## 1. Prasyarat
- Node.js ≥ 20
- Docker (buat jalanin Postgres + pgvector)
- API key DeepSeek (dan/atau provider embedding yang kamu pakai)

## 2. Setup

```bash
# 1. Install dependency
npm install

# 2. Copy environment variables
cp .env.example .env
# lalu isi DEEPSEEK_API_KEY, EMBEDDING_API_KEY, JWT_SECRET, dst di .env

# 3. Jalankan Postgres + pgvector lewat Docker
docker compose up -d

# 4. Generate Prisma client
npx prisma generate

# 5. Jalankan migration awal (bikin tabel User, Document, Chunk, ChatMessage)
npx prisma migrate dev --name init

# 6. Jalankan migration manual buat kolom vector + index
#    (Prisma belum native support tipe `vector`)
docker exec -i rag-chat-postgres psql -U postgres -d ragchat < prisma/migrations/manual_add_vector.sql

# 7. Jalankan server
npm run start:dev
```

Server jalan di `http://localhost:3000`.

## 3. Cek koneksi database (opsional)
```bash
npx prisma studio
```

## 4. Endpoint yang tersedia

| Method | Endpoint | Auth | Deskripsi |
|---|---|---|---|
| POST | `/auth/register` | - | Register user baru |
| POST | `/auth/login` | - | Login, dapet JWT |
| POST | `/documents` | Bearer | Upload PDF/TXT (multipart, field `file`) |
| GET | `/documents` | Bearer | List dokumen milik user |
| GET | `/documents/:id` | Bearer | Detail 1 dokumen |
| DELETE | `/documents/:id` | Bearer | Hapus dokumen |
| GET | `/documents/:id/messages` | Bearer | History chat dokumen tsb |
| POST | `/documents/:id/chat` | Bearer | Kirim pertanyaan, body: `{ "message": "..." }` |

Semua endpoint (kecuali auth) butuh header:
```
Authorization: Bearer <accessToken>
```

## 5. Testing manual cepat (curl)

```bash
# Register
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'

# Upload dokumen (pakai accessToken dari response register/login)
curl -X POST http://localhost:3000/documents \
  -H "Authorization: Bearer <TOKEN>" \
  -F "file=@./contoh.pdf"

# Chat
curl -X POST http://localhost:3000/documents/<DOCUMENT_ID>/chat \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"message":"Ringkas isi dokumen ini"}'
```

## 6. Troubleshooting

**Error `type "vector" does not exist`**
Extension pgvector belum aktif. Jalankan ulang `manual_add_vector.sql`, atau manual:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

**Error saat `npx prisma generate` (gagal fetch engine/checksum)**
Biasanya masalah jaringan/proxy. Coba lagi, atau jalankan dengan:
```bash
PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1 npx prisma generate
```

**Embedding API error 401/403**
Cek `EMBEDDING_API_KEY` dan `EMBEDDING_BASE_URL` di `.env`. Kalau DeepSeek belum
menyediakan endpoint embedding di akunmu, ganti ke provider lain yang
OpenAI-compatible (tinggal ganti base URL & model-nya, response shape sudah
mengikuti format `{ data: [{ embedding: number[] }] }`).

## 7. Struktur folder

```
src/
  auth/            # register, login, JWT strategy & guard
  prisma/          # PrismaService (shared, global module)
  documents/       # upload, extract teks, CRUD dokumen
  embedding/       # chunking + panggil embedding API
  chat/            # retrieval (pgvector) + panggil DeepSeek + history
  app.module.ts
  main.ts
prisma/
  schema.prisma
  migrations/manual_add_vector.sql
docker-compose.yml
.env.example
```
