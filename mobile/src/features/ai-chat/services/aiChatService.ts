import { z } from 'zod';
import { axiosClient } from '@/src/lib/api/axiosClient';
import { acceptedSchema, conversationSchema, messageSchema, type InputType } from '../schemas/chat';

import type { CurrentLocation } from '../utils/submission';

export const AI_API = '/v1/ai';

const conversations = AI_API + '/conversations';
const messages = AI_API + '/messages';
const pageOf = <T extends z.ZodType>(content: T) => z.object({
  content: z.array(content), page: z.number(), total_pages: z.number(),
});
async function data<T extends z.ZodType>(request: Promise<{ data: unknown }>, schema: T): Promise<z.infer<T>> {
  const envelope = z.object({ success: z.literal(true), data: z.unknown() }).parse((await request).data);
  return schema.parse(envelope.data);
}
export const aiChat = {
  create: (signal?: AbortSignal) => data(axiosClient.post(conversations, {}, { signal }), conversationSchema),
  list: (page: number, signal: AbortSignal) => data(axiosClient.get(conversations, { params: { page }, signal }), pageOf(conversationSchema)),
  detail: (id: string, signal: AbortSignal) => data(axiosClient.get(conversations + '/' + id, { signal }), conversationSchema),
  rename: (id: string, title: string) => data(axiosClient.patch(conversations + '/' + id, { title }), conversationSchema),
  delete: (id: string) => axiosClient.delete(conversations + '/' + id),
  history: (id: string, page: number, signal: AbortSignal) => data(axiosClient.get(conversations + '/' + id + '/messages',
    { params: { page }, signal }), pageOf(messageSchema)),
  send: (id: string, content: string, input_type: InputType, client_request_id: string, signal?: AbortSignal, current_location?: CurrentLocation) => data(
    axiosClient.post(conversations + '/' + id + '/messages', { content, input_type, client_request_id, ...(current_location ? { current_location } : {}) },
      signal ? { signal } : undefined), acceptedSchema),
  message: (id: string, signal: AbortSignal) => data(axiosClient.get(messages + '/' + id, { signal }), messageSchema),
  cancel: (id: string) => data(axiosClient.post(messages + '/' + id + '/cancel'), messageSchema),
  regenerate: (id: string) => data(axiosClient.post(messages + '/' + id + '/regenerate'), messageSchema),
};
