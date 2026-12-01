import AsyncStorage from '@react-native-async-storage/async-storage';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aiChat } from '../services/aiChatService';
import { messageInput, terminal, type InputType, type Message } from '../schemas/chat';
import { chatError } from '../constants';
import { syncAiBusiness } from '../utils/confirmationCache';
import { useAIStream } from './useAIStream';
import { prepareSubmission, type Submission, type CurrentLocation } from '../utils/submission';
import { z } from 'zod';

const keys = {
  list: ['ai', 'conversations'] as const,
  detail: (id: string | undefined) => ['ai', 'conversation', id] as const,
  messages: (id: string | undefined) => ['ai', 'messages', id] as const,
};
type MessagePage = Awaited<ReturnType<typeof aiChat.history>>;
const nextPage = (last: { page: number; total_pages: number }) => last.page + 1 < last.total_pages ? last.page + 1 : undefined;

export function useAIChat(owner: string, foreground: boolean) {
  const client = useQueryClient();
  const [selected, select] = useState<string>();
  const storageKey = 'chargeops.ai.active.v1.' + owner;
  const touchedSelection = useRef(false);
  useEffect(() => {
    let current = true;
    void AsyncStorage.getItem(storageKey).then((id) => {
      if (current && !touchedSelection.current && id && z.uuid().safeParse(id).success) select(id);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [storageKey]);

  function choose(id?: string) {
    touchedSelection.current = true;
    select(id);
    void (id ? AsyncStorage.setItem(storageKey, id) : AsyncStorage.removeItem(storageKey)).catch(() => undefined);
  }
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [optimistic, setOptimistic] = useState<Message>();
  const [error, setError] = useState('');
  const pending = useRef(new Map<string, Submission>());
  const inFlight = useRef(false);
  const sessionRequests = useRef<AbortController>(undefined);
  useEffect(() => {
    const requests = new AbortController();
    sessionRequests.current = requests;
    return () => requests.abort();
  }, []);
  const [cancelling, setCancelling] = useState(false);
  const scope = selected ?? '';
  const draft = drafts[scope] ?? '';
  const setDraft = (value: string) => setDrafts((previous) => ({ ...previous, [scope]: value }));
  const list = useInfiniteQuery({ queryKey: keys.list, initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => aiChat.list(pageParam, signal), getNextPageParam: nextPage });
  const detail = useQuery({ queryKey: keys.detail(selected), enabled: !!selected,
    queryFn: ({ signal }) => aiChat.detail(selected!, signal) });
  const history = useInfiniteQuery({ queryKey: keys.messages(selected), enabled: !!selected, initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => aiChat.history(selected!, pageParam, signal), getNextPageParam: nextPage });
  const historyMessages = useMemo(() => [...new Map(history.data?.pages
    .flatMap((page) => page.content).map((item) => [item.id, item])).values()], [history.data]);
  const active = historyMessages.find((item) => item.role === 'ASSISTANT' && !terminal(item.status));
  const putMessages = useCallback((id: string, ...items: Message[]) => {
    client.setQueryData<InfiniteData<MessagePage>>(keys.messages(id), (previous) => {
      if (!previous) return { pages: [{ content: items, page: 0, total_pages: 1 }], pageParams: [0] };
      const updated = new Map(items.map((item) => [item.id, item]));
      const known = new Set(previous.pages.flatMap((page) => page.content.map((item) => item.id)));
      return { ...previous, pages: previous.pages.map((page, index) => ({
        ...page, content: [...(index === 0 ? items.filter((item) => !known.has(item.id)) : []),
          ...page.content.map((item) => updated.get(item.id) ?? item)],
      })) };
    });
  }, [client]);
  const finish = useCallback((message: Message) => {
    putMessages(message.conversation_id, message);
    void client.invalidateQueries({ queryKey: keys.messages(message.conversation_id) });
  }, [client, putMessages]);
  const stream = useAIStream(active, foreground && !cancelling && !!selected, finish);

  const send = useMutation({
    mutationFn: async (submission: Submission) => {
      const signal = sessionRequests.current?.signal;
      if (!signal || signal.aborted) throw new Error('Session ended');
      submission.conversation ??= (await aiChat.create(signal)).id;
      return aiChat.send(submission.conversation, submission.content, submission.type, submission.requestId, signal, submission.currentLocation);
    },
  });
  const cancel = useMutation({ mutationFn: aiChat.cancel });
  const regenerate = useMutation({ mutationFn: aiChat.regenerate });
  const rename = useMutation({ mutationFn: ({ id, title }: { id: string; title: string }) => aiChat.rename(id, title) });
  const remove = useMutation({ mutationFn: aiChat.delete });

  async function submit(value = draft, requestedType?: InputType, currentLocation?: CurrentLocation) {
    const parsed = messageInput.safeParse(value);
    if (!parsed.success || inFlight.current || active || history.isPending && selected) return;
    setError('');
    inFlight.current = true;
    touchedSelection.current = true;
    const submission = prepareSubmission(pending.current.get(scope), parsed.data, requestedType, selected, randomUUID);
    if (currentLocation) submission.currentLocation = currentLocation;
    const type = submission.type;
    pending.current.set(scope, submission);
    setOptimistic({ id: submission.requestId, conversation_id: scope, role: 'USER', status: 'PENDING',
      content: parsed.data, created_at: new Date().toISOString(), actions: [] });
    try {
      const pair = await send.mutateAsync(submission);
      const id = pair.assistant_message.conversation_id;
      await client.cancelQueries({ queryKey: keys.messages(id) });
      putMessages(id, pair.assistant_message, pair.user_message);
      if (pair.assistant_message.status === 'COMPLETED') syncAiBusiness(client);
      pending.current.delete(scope);
      setDrafts((previous) => ({ ...previous, [scope]: previous[scope]?.trim() === parsed.data ? '' : previous[scope] ?? '',
        ...(selected ? {} : { [id]: previous[scope]?.trim() === parsed.data ? '' : previous[scope] ?? '' }) }));
      choose(id);
      void client.invalidateQueries({ queryKey: keys.list });
      void client.invalidateQueries({ queryKey: keys.detail(id) });
      return pair.assistant_message.id;
    } catch (failure) {
      if (sessionRequests.current?.signal.aborted) return;
      if (!selected && submission.conversation) void client.invalidateQueries({ queryKey: keys.list });
      setError(chatError(failure, 'Chưa gửi được tin nhắn. Bạn có thể thử gửi lại.'));
      if (type === 'VOICE') setDrafts((previous) => ({ ...previous, [scope]: parsed.data }));
    } finally {
      setOptimistic(undefined);
      inFlight.current = false;
    }
  }

  async function stop() {
    if (!active || inFlight.current) return;
    inFlight.current = true;
    setError('');
    setCancelling(true);
    try { finish(await cancel.mutateAsync(active.id)); }
    catch (failure) { setError(chatError(failure, 'Chưa xác nhận được việc dừng. Bạn có thể thử lại.')); }
    finally { setCancelling(false); inFlight.current = false; }
  }
  const activeId = active?.id;
  const { mutateAsync: regenerateMessage } = regenerate;
  const retry = useCallback(async (id: string) => {
    if (!selected || activeId || inFlight.current) return;
    inFlight.current = true;
    setError('');
    try {
      await client.cancelQueries({ queryKey: keys.messages(selected) });
      putMessages(selected, await regenerateMessage(id));
      void client.invalidateQueries({ queryKey: keys.list });
    } catch (failure) { setError(chatError(failure)); }
    finally { inFlight.current = false; }
  }, [activeId, client, putMessages, regenerateMessage, selected]);
  function open(id?: string) {
    if (inFlight.current) return;
    setError('');
    choose(id);
  }
  async function changeTitle(id: string, title: string) {
    const result = await rename.mutateAsync({ id, title });
    client.setQueryData(keys.detail(id), result);
    void client.invalidateQueries({ queryKey: keys.list });
  }
  async function deleteConversation(id: string) {
    await remove.mutateAsync(id);
    if (selected === id) open();
    setDrafts((previous) => {
      const remaining = { ...previous };
      delete remaining[id];
      return remaining;
    });
    pending.current.delete(id);
    client.removeQueries({ queryKey: keys.detail(id) });
    client.removeQueries({ queryKey: keys.messages(id) });
    void client.invalidateQueries({ queryKey: keys.list });
  }
  const messages = optimistic ? [optimistic, ...historyMessages] : historyMessages;
  return { selected, draft, setDraft, open, list, detail, history, messages, active, stream, error,
    submit, stop, retry, changeTitle, deleteConversation, cancelling,
    busy: send.isPending || cancel.isPending || regenerate.isPending };
}
