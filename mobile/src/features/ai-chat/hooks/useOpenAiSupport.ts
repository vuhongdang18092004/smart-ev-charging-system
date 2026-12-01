import { useRouter } from 'expo-router';
import { useAuth } from '@/src/providers/AuthProvider';
import { prepareAiEntry, type AiEntryContext } from '../store/aiEntry';

export function useOpenAiSupport() {
  const router = useRouter();
  const { state } = useAuth();
  return (context: AiEntryContext) => {
    if (state.status !== 'authenticated') return;
    prepareAiEntry(state.user.id, context);
    router.navigate('/(tabs)/ai-chat');
  };
}
