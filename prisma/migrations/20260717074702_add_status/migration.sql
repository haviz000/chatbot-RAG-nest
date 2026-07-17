-- Aktifkan extension pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Tambah kolom embedding (Prisma pake Unsupported type)
ALTER TABLE "Chunk" ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- Index HNSW (karena ivfflat cuma support max 2000 dimensi)
CREATE INDEX IF NOT EXISTS chunk_embedding_idx
  ON "Chunk" USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 200);
