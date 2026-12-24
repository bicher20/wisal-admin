import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, apiWithNewFields, errorMessage, fieldErrors, resetCsrf, withQuery } from '@/lib/api';

const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('withQuery', () => {
  it('ignore les valeurs vides et conserve nombres et booléens', () => {
    expect(withQuery('/x', { a: 'b', vide: '', nul: null, n: 0, ok: false, obj: { z: 1 } })).toBe('/x?a=b&n=0&ok=false');
    expect(withQuery('/x', {})).toBe('/x');
  });
});

describe('fieldErrors / errorMessage', () => {
  it('transforme les issues Zod en messages par champ', () => {
    const e = new ApiError(400, 'VALIDATION_ERROR', 'Données invalides.', [{ path: ['email'], message: 'Adresse invalide' }, { path: ['seo', 'title'], message: 'Trop long' }, { path: ['email'], message: 'second' }]);
    expect(fieldErrors(e)).toEqual({ email: 'Adresse invalide', 'seo.title': 'Trop long' });
    expect(fieldErrors(new Error('x'))).toEqual({});
  });
  it('message lisible même sans réponse de l’API', () => {
    expect(errorMessage(new ApiError(403, 'FORBIDDEN', 'Accès refusé.'))).toBe('Accès refusé.');
    expect(errorMessage(new TypeError('fetch failed'))).toMatch(/Connexion à l’API impossible/);
  });
});

describe('api()', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    resetCsrf();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('envoie le jeton CSRF et les cookies sur une écriture', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { csrfToken: 'tok' })).mockResolvedValueOnce(json(201, { id: '1' }));
    await expect(api('/api/admin/x', { body: { a: 1 } })).resolves.toEqual({ id: '1' });
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('http://api.test/api/admin/x');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-CSRF-Token']).toBe('tok');
    expect(init.body).toBe('{"a":1}');
  });

  it('renouvelle la session sur 401 puis rejoue la requête', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHORIZED', message: 'Session expirée.' }))
      .mockResolvedValueOnce(json(200, { csrfToken: 'tok' }))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    await expect(api('/api/admin/crm/leads')).resolves.toEqual({ items: [] });
    expect(fetchMock.mock.calls[2]![0]).toBe('http://api.test/api/auth/refresh');
  });

  it('redemande un jeton CSRF si l’API le refuse', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { csrfToken: 'vieux' }))
      .mockResolvedValueOnce(json(403, { code: 'CSRF_INVALID', message: 'Jeton invalide.' }))
      .mockResolvedValueOnce(json(200, { csrfToken: 'neuf' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api('/api/admin/x', { method: 'DELETE' })).resolves.toBeNull();
    expect(fetchMock.mock.calls[3]![1].headers['X-CSRF-Token']).toBe('neuf');
  });

  it('remonte le message français de l’API', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { code: 'NOT_FOUND', message: 'Demande introuvable.' }));
    await expect(api('/api/admin/crm/leads/x')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Demande introuvable.' });
  });
});

describe('champs récents (API pas encore à jour)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    resetCsrf();
    fetchMock.mockReset();
    fetchMock.mockImplementationOnce(async () => json(200, { csrfToken: 'tok' }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const sent = () => fetchMock.mock.calls.slice(1).map(([, init]) => JSON.parse(init.body));

  it('ancienne API : le corps refusé pour un champ inconnu est renvoyé une fois sans lui', async () => {
    fetchMock
      .mockResolvedValueOnce(json(400, { code: 'VALIDATION_ERROR', message: 'Données invalides.', details: [{ code: 'unrecognized_keys', path: [], message: 'Champ inconnu' }] }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    await expect(apiWithNewFields('/x', { body: { decision: 'approve', updatedAt: 'd' } }, ['updatedAt'])).resolves.toEqual({ ok: true });
    expect(sent()).toEqual([{ decision: 'approve', updatedAt: 'd' }, { decision: 'approve' }]);
  });
  it('un vrai refus n’est jamais contourné', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { code: 'LISTING_CHANGED', message: 'Modifiée.' }));
    await expect(apiWithNewFields('/x', { body: { updatedAt: 'd' } }, ['updatedAt'])).rejects.toMatchObject({ code: 'LISTING_CHANGED' });
    fetchMock.mockResolvedValueOnce(json(400, { code: 'VALIDATION_ERROR', message: 'x', details: [{ code: 'too_small', path: ['reason'], message: 'court' }] }));
    await expect(apiWithNewFields('/x', { body: { updatedAt: 'd' } }, ['updatedAt'])).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(sent()).toHaveLength(2);
  });
});
