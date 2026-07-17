import { Module } from "@nestjs/common";
import { EmbeddingModule } from "../embedding/embedding.module";
import { EmbeddingQueueService } from "./embedding-queue.service";
import { EmbeddingWorkerService } from "./embedding-worker.service";

@Module({
  imports: [EmbeddingModule],
  providers: [EmbeddingQueueService, EmbeddingWorkerService],
  exports: [EmbeddingQueueService],
})
export class QueueModule {}
