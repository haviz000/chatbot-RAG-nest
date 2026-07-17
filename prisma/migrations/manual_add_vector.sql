-- Jalankan file ini SETELAH `npx prisma migrate dev --name init` sukses.
-- Prisma belum punya native type untuk pgvector, jadi kolom embedding
-- ditambahkan manual lewat raw SQL.
--
-- Cara pakai:
--   psql $DATABASE_URL -f prisma/migrations/manual_add_vector.sql
-- atau jalankan isinya lewat client psql/adminer/TablePlus manapun.

-- 1. Aktifkan extension pgvector (sekali per database)
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Tambahkan kolom embedding ke tabel Chunk
--    1536 = dimensi embedding OpenAI-compatible (text-embedding-3-small).
--    Kalau provider embedding kamu beda dimensinya, sesuaikan angka ini.
ALTER TABLE "Chunk" ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- 3. Index untuk mempercepat cosine similarity search
CREATE INDEX IF NOT EXISTS chunk_embedding_idx
  ON "Chunk" USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);
