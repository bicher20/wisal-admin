import { env } from './env';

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

let csrfToken: string | undefined;

async function csrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  const res = await parse<{ csrfToken: string }>(await fetch(`${env.NEXT_PUBLIC_API_URL}/api/auth/csrf`, { credentials: 'include' }));
  csrfToken = res.csrfToken;
  return csrfToken;
}

/** Oublie le jeton CSRF (après déconnexion, ou si l'API le refuse). */
export function resetCsrf() {
  csrfToken = undefined;
}

type Query = Record<string, unknown>;

export function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if ((typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'boolean') p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * Appel à l'API depuis le navigateur : cookies httpOnly, jeton CSRF sur toute écriture,
 * renouvellement automatique de la session (jeton d'accès de 15 min) puis nouvel essai.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData; query?: Query } = {}): Promise<T> {
  const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET');
  const url = `${env.NEXT_PUBLIC_API_URL}${withQuery(path, init.query)}`;
  const run = async () => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (method !== 'GET') headers['X-CSRF-Token'] = await csrf();
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(url, { method, credentials: 'include', headers, body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined) });
  };
  let res = await run();
  if (res.status === 403 && method !== 'GET') {
    const peek = await res.clone().json().catch(() => null);
    if (peek?.code === 'CSRF_INVALID') {
      resetCsrf();
      res = await run();
    }
  }
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    const refreshed = await fetch(`${env.NEXT_PUBLIC_API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': await csrf() } });
    if (refreshed.ok) res = await run();
  }
  return parse<T>(res);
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
