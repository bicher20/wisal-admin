// @vitest-environment jsdom
import { Button } from 'antd';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { saved, useAction } from '@/lib/hooks';

/** Toute écriture (G6) : deux clics au même instant n'envoient qu'une fois ; deux écritures différentes partent toutes les deux. */
beforeAll(installerNavigateur);
afterEach(cleanup);
const differe = () => {
  let ok!: (v?: unknown) => void;
  const p = new Promise((r) => (ok = r));
  return { p, ok };
};
let action: ReturnType<typeof useAction<unknown, unknown>>;
function Essai({ fn, fait }: { fn: (v: unknown) => Promise<unknown>; fait?: () => void }) {
  const a = useAction(fn, { success: 'Fait', onSuccess: fait });
  // eslint-disable-next-line react-hooks/globals -- poignée du test
  action = a;
  return <Button onClick={() => a.mutate({ id: 1 })}>Envoyer</Button>;
}

describe('écritures simultanées', { timeout: 60_000 }, () => {
  it('double clic : un seul envoi, un seul résultat ; ensuite, un nouvel envoi est possible', async () => {
    const d = differe();
    const fn = vi.fn(() => d.p);
    const fait = vi.fn();
    afficher(<Essai fn={fn} fait={fait} />);
    const b = screen.getByText('Envoyer').closest('button')!;
    act(() => {
      b.click();
      b.click();
    });
    await waitFor(() => expect(fn).toHaveBeenCalled());
    expect(fn).toHaveBeenCalledTimes(1);
    await act(async () => d.ok());
    await waitFor(() => expect(fait).toHaveBeenCalledTimes(1));
    act(() => action.mutate({ id: 1 }));
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  });

  it('deux lignes différentes, deux fichiers : tous les envois partent', async () => {
    const fn = vi.fn(async () => undefined);
    afficher(<Essai fn={fn} />);
    act(() => {
      action.mutate({ id: 1 });
      action.mutate({ id: 2 });
      action.mutate(new File(['a'], 'a.png'));
      action.mutate(new File(['b'], 'b.png'));
    });
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(4));
  });

  it('formulaire renvoyé pendant l’envoi : même saisie, même envoi ; saisie changée, refusée et gardée', async () => {
    const d = differe();
    const fn = vi.fn(() => d.p);
    afficher(<Essai fn={fn} />);
    const saisie = (texte: string) => Object.assign(() => null, { signature: texte });
    const resultats: Promise<boolean>[] = [];
    act(() => void resultats.push(saved(action.mutateAsync(saisie('A'))), saved(action.mutateAsync(saisie('A'))), saved(action.mutateAsync(saisie('A et la suite')))));
    await act(async () => d.ok());
    expect(await Promise.all(resultats)).toEqual([true, true, false]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Enregistrement en cours/)).toBeTruthy();
  });

  it('valeur qui se contient elle-même : l’envoi part quand même', async () => {
    const fn = vi.fn(async () => undefined);
    afficher(<Essai fn={fn} />);
    const boucle: Record<string, unknown> = {};
    boucle.soi = boucle;
    act(() => action.mutate(boucle));
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
  });
});

describe('envoi resté sans réponse', { timeout: 60_000 }, () => {
  afterEach(() => void vi.restoreAllMocks());
  it('abandonné après le délai, avec un message ; le même geste redevient possible', async () => {
    // Délai d'un envoi raccourci (60 s → 40 ms) ; comme fetch, un signal abandonné rejette tout de suite
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => timeout(ms === 60_000 ? 40 : ms));
    let envois = 0;
    let muet = true;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (String(url).endsWith('/api/auth/csrf')) return new Response(JSON.stringify({ csrfToken: 'c' }), { status: 200 });
      envois++;
      if (!muet) return new Response('{}', { status: 200 });
      return new Promise((_, non) => {
        if (init.signal?.aborted) non(init.signal.reason);
        else init.signal?.addEventListener('abort', () => non(init.signal!.reason));
      });
    });
    const { api } = await import('@/lib/api');
    afficher(<Essai fn={(v) => api('/api/x', { body: v })} />);
    const b = screen.getByText('Envoyer').closest('button')!;
    act(() => b.click());
    expect((await screen.findByText(/Pas de réponse/, {}, { timeout: 5_000 })).textContent).toMatch(/vérifiez/i);
    muet = false;
    act(() => b.click());
    expect(await screen.findByText('Fait', {}, { timeout: 5_000 })).toBeTruthy();
    expect(envois).toBe(2);
  });
});
