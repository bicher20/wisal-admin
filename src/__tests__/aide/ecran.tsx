import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';

/** Ce que jsdom n'a pas et qu'Ant Design lit à l'affichage. */
export function installerNavigateur() {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
}

/** Écran affiché avec le cache de requêtes et les messages d'Ant Design, comme dans l'admin. */
export function afficher(ecran: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <App>{ecran}</App>
    </QueryClientProvider>,
  );
}

export type Appel = { path: string; method: string; body?: unknown; query?: Record<string, unknown> };
