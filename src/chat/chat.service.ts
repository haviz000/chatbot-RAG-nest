import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { DocumentsService } from '../documents/documents.service';
import { ChatMessageSchema } from './schemas/chat-message.schema';

const TOP_K = 5;

interface RetrievedChunk {
  content: string;
}

interface SSEEvent {
  type: 'user-message' | 'token' | 'done' | 'error';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(
    private prisma: PrismaService,
    private embedding: EmbeddingService,
    private documentsService: DocumentsService,
    private config: ConfigService,
  ) {
    this.apiKey = this.config.get<string>('DEEPSEEK_API_KEY') ?? '';
    this.baseUrl = this.config.get<string>('DEEPSEEK_BASE_URL') ?? 'https://api.deepseek.com';
  }

  async getHistory(userId: string, documentId: string) {
    await this.documentsService.assertOwnership(userId, documentId);

    const messages = await this.prisma.chatMessage.findMany({
      where: { documentId },
      orderBy: { createdAt: 'asc' },
    });

    return messages.map((m: { id: string; role: string; content: string; createdAt: Date }) =>
      ChatMessageSchema.parse({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
      }),
    );
  }

  /**
   * Async generator yang yield SSE events:
   *   { type: 'user-message', message: ... }   → setelah simpan pesan user
   *   { type: 'token', content: '...' }         → tiap token dari DeepSeek
   *   { type: 'done', userMessage: ..., assistantMessage: ... } → selesai + simpan DB
   */
  async *sendMessageStream(
    userId: string,
    documentId: string,
    question: string,
  ): AsyncGenerator<SSEEvent> {
    // 1. Pastikan dokumen milik user ini
    await this.documentsService.assertOwnership(userId, documentId);

    // 2. Simpan pesan user
    const userMessage = await this.prisma.chatMessage.create({
      data: { role: 'user', content: question, documentId },
    });

    yield {
      type: 'user-message',
      message: ChatMessageSchema.parse({
        id: userMessage.id,
        role: userMessage.role,
        content: userMessage.content,
        createdAt: userMessage.createdAt,
      }),
    };

    // 3. Retrieval: cari chunk relevan
    const relevantChunks = await this.retrieveRelevantChunks(documentId, question);

    // 4. Stream jawaban dari DeepSeek, kumpulin token
    let fullContent = '';
    for await (const token of this.streamFromDeepSeek(question, relevantChunks)) {
      fullContent += token;
      yield { type: 'token', content: token };
    }

    // 5. Simpan jawaban assistant ke DB
    const assistantMessage = await this.prisma.chatMessage.create({
      data: { role: 'assistant', content: fullContent, documentId },
    });

    yield {
      type: 'done',
      userMessage: ChatMessageSchema.parse({
        id: userMessage.id,
        role: userMessage.role,
        content: userMessage.content,
        createdAt: userMessage.createdAt,
      }),
      assistantMessage: ChatMessageSchema.parse({
        id: assistantMessage.id,
        role: assistantMessage.role,
        content: assistantMessage.content,
        createdAt: assistantMessage.createdAt,
      }),
    };
  }

  // ── helpers ──────────────────────────────────────

  private async retrieveRelevantChunks(
    documentId: string,
    question: string,
  ): Promise<string[]> {
    const questionVector = await this.embedding.embed(question);
    const vectorLiteral = `[${questionVector.join(',')}]`;

    const results = await this.prisma.$queryRaw<RetrievedChunk[]>`
      SELECT content
      FROM "Chunk"
      WHERE "documentId" = ${documentId}
      ORDER BY embedding <=> ${vectorLiteral}::vector
      LIMIT ${TOP_K}
    `;

    return results.map((r: RetrievedChunk) => r.content);
  }

  /**
   * Panggil DeepSeek API dgn stream:true, parse SSE, yield tiap token.
   */
  private async *streamFromDeepSeek(
    question: string,
    chunks: string[],
  ): AsyncGenerator<string> {
    const context =
      chunks.length > 0
        ? chunks.join('\n\n---\n\n')
        : '(tidak ada konteks relevan ditemukan)';

    const systemPrompt = [
      'Kamu adalah asisten yang menjawab pertanyaan HANYA berdasarkan konteks dokumen yang diberikan.',
      'Jika jawaban tidak ada di dalam konteks, katakan dengan jujur bahwa informasi tersebut tidak ditemukan di dokumen.',
      'Jangan mengarang informasi di luar konteks yang diberikan.',
    ].join(' ');

    const userPrompt = `Konteks dari dokumen:\n${context}\n\nPertanyaan: ${question}`;

    const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-v4-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        stream: true,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      this.logger.error(`DeepSeek streaming API error: ${response.status} ${errText}`);
      throw new Error('Gagal mendapatkan jawaban dari AI');
    }

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      // Simpan baris terakhir yg mungkin belum lengkap ke buffer
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;

        const data = trimmed.slice(6).trim();
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const token: string | undefined =
            parsed.choices?.[0]?.delta?.content;
          if (token) {
            yield token;
          }
        } catch {
          // skip parse error, lanjut aja
        }
      }
    }
  }
}
