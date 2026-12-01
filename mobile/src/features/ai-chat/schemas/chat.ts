import { z } from 'zod';

export const MAX_MESSAGE = 3000;
export const messageInput = z.string().trim().min(1).max(MAX_MESSAGE);
export const titleInput = z.string().trim().min(1).max(255);
export const statusSchema = z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED']);
export const terminal = (status: z.infer<typeof statusSchema>) => status !== 'PENDING' && status !== 'PROCESSING';
const nullableText = z.string().nullish();
export const conversationSchema = z.object({
  id: z.uuid(), title: z.string(), created_at: z.string(), updated_at: z.string(),
});
export const messageSchema = z.object({
  id: z.uuid(), conversation_id: z.uuid(), role: z.enum(['USER', 'ASSISTANT']), status: statusSchema,
  content: z.string(), speech_text: nullableText, error_code: nullableText,
  input_type: z.enum(['TEXT', 'VOICE']).nullish(), reply_to_message_id: z.uuid().nullish(),
  actions: z.array(z.unknown()).default([]), created_at: z.string(),
});
export const acceptedSchema = z.object({ user_message: messageSchema, assistant_message: messageSchema });
export const eventSchema = z.object({
  message_id: z.uuid(), sequence: z.number().int().positive(), content: nullableText,
  status: statusSchema, error_code: nullableText,
});
export type Conversation = z.infer<typeof conversationSchema>;
export type Message = z.infer<typeof messageSchema>;
export type ChatEvent = z.infer<typeof eventSchema>;
export type InputType = 'TEXT' | 'VOICE';
