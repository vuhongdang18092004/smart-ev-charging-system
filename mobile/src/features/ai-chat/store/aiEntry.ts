import { create } from 'zustand';

export interface AiEntryContext {
  source: 'station' | 'vehicle' | 'suggestion';
  stationId?: string;
  vehicleId?: string;
  suggestionReference?: string;
  prompt: string;
}
type Entry = { owner: string; context: AiEntryContext };
export const useAiEntry = create<{ entry?: Entry }>(() => ({}));
export function prepareAiEntry(owner: string, context: AiEntryContext) {
  useAiEntry.setState({ entry: { owner, context } });
}
