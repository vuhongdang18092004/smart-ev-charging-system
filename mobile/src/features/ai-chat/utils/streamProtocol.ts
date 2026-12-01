import { eventSchema, terminal, type Message } from '../schemas/chat';

export function createSseParser(onEvent: (name: string, data: string) => void) {
  let buffer = '';
  return (chunk: string) => {
    buffer += chunk;
    let boundary: RegExpExecArray | null;
    while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
      const lines = buffer.slice(0, boundary.index).split(/\r?\n/);
      buffer = buffer.slice(boundary.index + boundary[0].length);
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
      const data = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, '')).join('\n');
      if (event && data) onEvent(event, data);
    }
    if (buffer.length > 262144) throw new Error('SSE frame too large');
  };
}

export function createMessageStream(initial: Message, apply: (message: Message) => void) {
  let message = initial;
  let sequence = 0;
  return (name: string, raw: string) => {
    if (terminal(message.status) || !['started', 'status', 'delta', 'completed', 'cancelled', 'error'].includes(name)) return;
    const event = eventSchema.safeParse(JSON.parse(raw));
    if (!event.success || event.data.message_id !== message.id || event.data.sequence <= sequence) return;
    const frame = event.data;
    // A late subscription can start with a terminal snapshot. The terminal event carries the same content.
    if (!sequence && name !== 'started') return;
    sequence = frame.sequence;
    const content = name === 'delta' ? message.content + (frame.content ?? '') : frame.content ?? message.content;
    message = { ...message, content, status: frame.status, error_code: frame.error_code };
    apply(message);
  };
}
