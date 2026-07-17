import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const WORDS_PER_CHUNK = 400;

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(private config: ConfigService) {
    this.apiKey = this.config.get<string>('EMBEDDING_API_KEY') ?? '';
    this.baseUrl = this.config.get<string>('EMBEDDING_BASE_URL') ?? 'https://api.deepseek.com';
    this.model = this.config.get<string>('EMBEDDING_MODEL') ?? 'deepseek-embedding';
  }

  /**
   * Pecah teks jadi chunk-chunk kecil, split sederhana per paragraf lalu
   * digabung sampai mendekati batas kata. Tidak pakai library NLP.
   */
  chunkText(text: string, wordsPerChunk: number = WORDS_PER_CHUNK): string[] {
    const paragraphs = text
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const chunks: string[] = [];
    let currentChunk: string[] = [];
    let currentWordCount = 0;

    for (const paragraph of paragraphs) {
      const wordCount = paragraph.split(/\s+/).length;

      if (currentWordCount + wordCount > wordsPerChunk && currentChunk.length > 0) {
        chunks.push(currentChunk.join('\n'));
        currentChunk = [];
        currentWordCount = 0;
      }

      currentChunk.push(paragraph);
      currentWordCount += wordCount;
    }

    if (currentChunk.length > 0) {
      chunks.push(currentChunk.join('\n'));
    }

    return chunks;
  }

  /**
   * Generate embedding vector untuk satu teks.
   */
  async embed(text: string): Promise<number[]> {
    const response = await fetch(`${this.baseUrl}/v1/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input: text,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      this.logger.error(`Embedding API error: ${response.status} ${errText}`);
      throw new Error(`Gagal generate embedding: ${response.status}`);
    }

    const data = await response.json();
    return data.data[0].embedding as number[];
  }

  /** Generate embedding untuk banyak chunk sekaligus (sekuensial, sederhana). */
  async embedBatch(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (const text of texts) {
      const vector = await this.embed(text);
      results.push(vector);
    }
    return results;
  }
}
