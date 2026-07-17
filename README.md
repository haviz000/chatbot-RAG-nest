# AI Document Chat — Backend

A NestJS backend for a RAG chatbot application: upload documents, automatic chunking + embedding, and Q&A chat based on the document's content (pgvector + DeepSeek).

## Stack
- NestJS + TypeScript
- Prisma ORM + PostgreSQL (with `pgvector` extension)
- JWT auth (passport-jwt)
- DeepSeek API + text-embedding-3-small (chat completion + embedding)

## 1. Prerequisites
- Node.js ≥ 20
- Docker (to run Postgres + pgvector)
- DeepSeek API key

## 2. Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy environment variables
cp .env.example .env

# 3. Run Postgres + pgvector via Docker
docker compose up -d

# 4. Generate Prisma client
npx prisma generate

# 5. Run initial migration (creates User, Document, Chunk, and ChatMessage tables)
npx prisma migrate dev --name init

# 6. Run manual migration for the vector column + index
#    (Prisma does not natively support the `vector` type yet)
docker exec -i rag-chat-postgres psql -U postgres -d ragchat < prisma/migrations/manual_add_vector.sql

# 7. Start the server
npm run start:dev