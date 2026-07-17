import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EmbeddingQueueService } from "../queue/embedding-queue.service";
import { Prisma } from "@prisma/client";

// pdf-parse tidak punya types yang rapi untuk ESM default import,
// pakai require supaya aman di runtime CommonJS NestJS.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require("pdf-parse");

const ALLOWED_MIME_TYPES = ["application/pdf", "text/plain"];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private embeddingQueue: EmbeddingQueueService,
  ) {}

  async upload(userId: string, file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("File tidak ditemukan");
    }
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        "Hanya file PDF atau TXT yang diperbolehkan",
      );
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException("Ukuran file maksimal 5MB");
    }

    // 1. Extract teks dulu (cepat, karena cuma parsing)
    const text = await this.extractText(file);
    if (!text || text.trim().length === 0) {
      throw new BadRequestException(
        "Tidak ada teks yang bisa diekstrak dari file ini",
      );
    }

    // 2. Simpan dokumen dengan status "In Progress"
    const document = await this.prisma.document.create({
      data: {
        title: file.originalname,
        userId,
        status: "In Progress",
      },
    });

    // 3. Queue job embedding (proses chunking + embedding di background via BullMQ)
    await this.embeddingQueue.addEmbeddingJob(document.id, text);

    return {
      id: document.id,
      title: document.title,
      status: document.status,
      createdAt: document.createdAt,
    };
  }

  private async extractText(file: Express.Multer.File): Promise<string> {
    if (file.mimetype === "application/pdf") {
      const parsed = await pdfParse(file.buffer);
      return parsed.text as string;
    }
    // text/plain
    return file.buffer.toString("utf-8");
  }

  async findAll(userId: string) {
    const documents = await this.prisma.document.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { chunks: true } } },
    });

    return documents.map(
      (d: {
        id: string;
        title: string;
        status: string;
        createdAt: Date;
        _count: { chunks: number };
      }) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        createdAt: d.createdAt,
        chunkCount: d._count.chunks,
      }),
    );
  }

  async findOne(userId: string, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { _count: { select: { chunks: true } } },
    });

    if (!document) throw new NotFoundException("Document not found");
    if (document.userId !== userId)
      throw new ForbiddenException("This document does not belong to you");

    return {
      id: document.id,
      title: document.title,
      status: document.status,
      createdAt: document.createdAt,
      chunkCount: document._count.chunks,
    };
  }

  async remove(userId: string, documentId: string) {
    // Pastikan dokumen milik user ini sebelum dihapus
    await this.findOne(userId, documentId);
    await this.prisma.document.delete({ where: { id: documentId } });
    return { success: true };
  }

  /** Dipakai internal oleh ChatModule untuk memastikan dokumen valid & milik user */
  async assertOwnership(userId: string, documentId: string) {
    return this.findOne(userId, documentId);
  }
}
