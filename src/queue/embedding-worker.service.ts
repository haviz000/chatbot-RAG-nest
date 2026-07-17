import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Worker } from "bullmq";
import { PrismaService } from "../prisma/prisma.service";
import { EmbeddingService } from "../embedding/embedding.service";
import { EmbeddingJobData } from "./embedding-queue.service";

@Injectable()
export class EmbeddingWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingWorkerService.name);
  private worker: Worker;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private embedding: EmbeddingService,
  ) {}

  onModuleInit() {
    const redisHost = this.config.get<string>("REDIS_HOST") ?? "localhost";
    const redisPort = this.config.get<number>("REDIS_PORT") ?? 6379;

    this.worker = new Worker<EmbeddingJobData>(
      "embedding",
      async (job) => {
        const { documentId, text } = job.data;
        this.logger.log(
          `Processing embedding job ${job.id} for document ${documentId}`,
        );

        try {
          // 1. Chunking
          const chunks = this.embedding.chunkText(text);
          this.logger.log(`Document split into ${chunks.length} chunks`);

          // 2. Generate embeddings per chunk lalu insert
          for (const chunkContent of chunks) {
            const vector = await this.embedding.embed(chunkContent);
            const vectorLiteral = `[${vector.join(",")}]`;

            await this.prisma.$executeRaw`
              INSERT INTO "Chunk" (id, content, "documentId", "createdAt", embedding)
              VALUES (gen_random_uuid(), ${chunkContent}, ${documentId}, now(), ${vectorLiteral}::vector)
            `;
          }

          // 3. Update status dokumen jadi success
          await this.prisma.document.update({
            where: { id: documentId },
            data: { status: "Success" },
          });

          this.logger.log(`Embedding completed for document ${documentId}`);
        } catch (error) {
          // 4. Kalau gagal, update status jadi failed
          await this.prisma.document.update({
            where: { id: documentId },
            data: { status: "Failed" },
          });

          this.logger.error(
            `Embedding failed for document ${documentId}: ${(error as Error).message}`,
          );
          throw error;
        }
      },
      {
        connection: {
          host: redisHost,
          port: redisPort,
        },
        concurrency: 2,
      },
    );

    this.worker.on("completed", (job) => {
      this.logger.log(`Job ${job.id} completed`);
    });

    this.worker.on("failed", (job, error) => {
      this.logger.error(`Job ${job?.id} failed: ${error.message}`);
    });

    this.logger.log("Embedding worker started");
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
