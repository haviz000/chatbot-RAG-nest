import { z } from 'zod';

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
  createdAt: z.date(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;
