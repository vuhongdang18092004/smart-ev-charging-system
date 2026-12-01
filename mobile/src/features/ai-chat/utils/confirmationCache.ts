import type { QueryClient } from '@tanstack/react-query';

export function syncAiBusiness(client:QueryClient) {
  for(const key of ['favorites','driver-vehicles','saved-trips','ai-confirmation']) {
    void client.invalidateQueries({queryKey:[key]});
  }
}

