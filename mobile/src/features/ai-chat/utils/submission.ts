import type { InputType } from '../schemas/chat';

export type CurrentLocation = { latitude: number; longitude: number; captured_at: string };
export type Submission = { requestId: string; content: string; type: InputType; conversation?: string; currentLocation?: CurrentLocation };

export function prepareSubmission(previous: Submission | undefined, content: string, requestedType: InputType | undefined,
  conversation: string | undefined, newId: () => string): Submission {
  const type = requestedType ?? (previous?.content === content ? previous.type : 'TEXT');
  if (previous?.content === content && previous.type === type) return previous;
  return { requestId: newId(), content, type, conversation: conversation ?? previous?.conversation };
}
