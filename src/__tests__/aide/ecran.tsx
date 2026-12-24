import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { fireEvent, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

/** Ce que jsdom n'a pas et qu'Ant Design lit à l'affichage. */
export function installerNavigateur() {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
}

/** Écran affiché avec le cache de requêtes et les messages d'Ant Design, comme dans l'admin. */
export function afficher(ecran: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const vue = render(
    <QueryClientProvider client={client}>
      <App>{ecran}</App>
    </QueryClientProvider>,
  );
  return { ...vue, client };
}

export type Appel = { path: string; method: string; body?: unknown; query?: Record<string, unknown> };

/** Saisie d'une date et heure au clavier, validée par « OK » comme à l'écran. */
export async function saisirDate(champ: HTMLInputElement, valeur: string) {
  fireEvent.mouseDown(champ);
  fireEvent.click(champ);
  fireEvent.focus(champ);
  fireEvent.change(champ, { target: { value: valeur } });
  const ok = await waitFor(() => {
    const b = document.querySelector<HTMLButtonElement>('button.ant-picker-ok');
    if (!b || b.disabled) throw new Error('bouton OK pas encore prêt');
    return b;
  }, { timeout: 20_000 });
  fireEvent.click(ok);
}
