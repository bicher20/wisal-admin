import { env } from './env';
import { fetchWithSession } from './session-refresh';

export { resetCsrf } from './session-refresh';

/** Erreur renvoyée par l'API Wisal : toujours { code, message, details? }, message en français. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function parse<T>(res: Response): Promise<T> {
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.code ?? 'ERROR', body?.message ?? 'Une erreur est survenue. Réessayez.', body?.details);
  return body as T;
}

type Query = Record<string, unknown>;

export function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if ((typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'boolean') p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/** Étapes de connexion : un 401 y dit « mauvais mot de passe » ou « code expiré », pas « session à renouveler ». */
const SIGN_IN = /^\/api\/auth\/(refresh|login|forgot-password|reset-password)(\/|$)/;

/**
 * Appel à l'API depuis le navigateur : cookies httpOnly, jeton CSRF sur toute écriture, renouvellement automatique de la
 * session (jeton d'accès de 15 min), partagé entre requêtes et onglets, puis nouvel essai.
 */
export async function apiResponse(path: string, init: { method?: string; body?: unknown; form?: FormData; query?: Query } = {}): Promise<Response> {
  const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  return fetchWithSession(
    method,
    (csrf) =>
      fetch(`${env.NEXT_PUBLIC_API_URL}${withQuery(path, init.query)}`, {
        method,
        credentials: 'include',
        headers: csrf ? { ...headers, 'X-CSRF-Token': csrf } : headers,
        body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
      }),
    { renew: !SIGN_IN.test(path) },
  );
}

export async function api<T>(path: string, init: Parameters<typeof apiResponse>[1] = {}): Promise<T> {
  return parse<T>(await apiResponse(path, init));
}

/** Message lisible pour l'utilisateur à partir de n'importe quelle erreur. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Connexion à l’API impossible. Vérifiez votre réseau et réessayez.';
}

/** Erreurs de validation (issues Zod de l'API) → { champ: message }. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const i of e.details as { path?: (string | number)[]; message?: string }[]) {
    const k = i.path?.join('.');
    if (k && i.message && !out[k]) out[k] = i.message;
  }
  return out;
}
