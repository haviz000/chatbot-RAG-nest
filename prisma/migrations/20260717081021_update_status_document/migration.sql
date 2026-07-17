-- DropIndex
DROP INDEX "chunk_embedding_idx";

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'In Progress';
