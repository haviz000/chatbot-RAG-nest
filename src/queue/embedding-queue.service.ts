import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bullmq";

export interface EmbeddingJobData {
  documentId: string;
  text: string;
}

@Injectable()
export class EmbeddingQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingQueueService.name);
  private queue: Queue<EmbeddingJobData>;

  constructor(private config: ConfigService) {
    const redisHost = this.config.get<string>("REDIS_HOST") ?? "localhost";
    const redisPort = this.config.get<number>("REDIS_PORT") ?? 6379;

    this.queue = new Queue<EmbeddingJobData>("embedding", {
      connection: { host: redisHost, port: redisPort },
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    });
  }

  async addEmbeddingJob(documentId: string, text: string): Promise<string> {
    const job = await this.queue.add("process-embedding", { documentId, text });
    this.logger.log(
      `Queued embedding job ${job.id} for document ${documentId}`,
    );
    return job.id ?? "";
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
