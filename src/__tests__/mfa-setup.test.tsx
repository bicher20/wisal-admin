// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }), useSearchParams: () => new URLSearchParams('suite=/crm') }));
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,AAAA' } }));

// API simulée : chaque préparation génère une nouvelle clé, comme l'API réelle
const calls = { setup: 0, enable: 0 };
let mfaEnabled = false;
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string) => {
      if (path === '/api/auth/me') return { id: 'u1', email: 'staff@wisal.test', firstName: 'Equipe', lastName: 'Test', kind: 'staff', mfaEnabled };
      if (path === '/api/auth/mfa/setup') {
        calls.setup++;
        return { secret: `CLE${calls.setup}`, otpauthUri: `otpauth://totp/Wisal?secret=CLE${calls.setup}` };
      }
      if (path === '/api/auth/mfa/enable') {
        calls.enable++;
        mfaEnabled = true;
        return { recoveryCodes: ['aaaa-1111', 'bbbb-2222'] };
      }
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});

beforeAll(async () => {
  // antd (grille responsive) lit matchMedia, absent de jsdom
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  // Premier import de l'écran (antd + ProComponents) chargé ici, hors du délai de 5 s de chaque test :
  // sur un poste lent il dépasse 5 s, le premier test expirait et son rendu tardif polluait le second.
  await import('@/app/securite/mfa-setup');
}, 60_000);
beforeEach(() => {
  calls.setup = 0;
  calls.enable = 0;
  mfaEnabled = false;
  replace.mockReset();
});
afterEach(cleanup);

async function renderSetup() {
  const { MfaSetup } = await import('@/app/securite/mfa-setup');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Comme après la connexion : le profil est déjà en cache quand /securite s'affiche
  qc.setQueryData(['me'], { id: 'u1', email: 'staff@wisal.test', firstName: 'Equipe', lastName: 'Test', kind: 'staff', mfaEnabled: false });
  render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <MfaSetup />
      </QueryClientProvider>
    </StrictMode>,
  );
}

describe('activation de la double authentification (/securite)', () => {
  it('une seule clé préparée même quand React rejoue les effets (StrictMode)', async () => {
    await renderSetup();
    await screen.findByText('CLE1');
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(calls.setup).toBe(1);
    expect(screen.queryByText('CLE2')).toBeNull();
  });

  it('montre les codes de secours après activation et ne quitte l’écran qu’après « J’ai noté mes codes »', async () => {
    await renderSetup();
    await screen.findByText('CLE1');
    fireEvent.change(screen.getByLabelText('Code affiché par l’application'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Activer/ }));
    await screen.findByText(/aaaa-1111/);
    expect(calls.enable).toBe(1);
    // L'écran des codes reste affiché : aucune redirection automatique
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(screen.getByText(/bbbb-2222/)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /J’ai noté mes codes/ }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/crm'));
  });
});
