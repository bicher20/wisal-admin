/**
 * Politique de sécurité du contenu (CSP) du back-office — audit sécurité du 18/12/2026.
 * Scripts : uniquement ceux portant le nonce de la requête ('strict-dynamic' : ils peuvent charger les modules de Next.js).
 * Un script injecté (XSS) ne connaît pas le nonce et ne s'exécute pas. Styles en ligne autorisés (Ant Design, CSS-in-JS).
 * Connexions réseau : l'API seulement ; images : l'admin et les médias publics.
 */
const origin = (u: string | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
};

export function buildAdminCsp(nonce: string, opts: { apiUrl?: string | undefined; mediaUrl?: string | undefined; dev?: boolean }): string {
  const api = origin(opts.apiUrl);
  const media = origin(opts.mediaUrl);
  const dev = opts.dev ?? false;
  const list = (...v: (string | null | false)[]) => [...new Set(v.filter((x): x is string => Boolean(x)))].join(' ');
  return [
    `default-src 'self'`,
    `script-src ${list("'self'", `'nonce-${nonce}'`, "'strict-dynamic'", dev && "'unsafe-eval'")}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src ${list("'self'", 'data:', 'blob:', media, api)}`,
    `font-src 'self' data:`,
    // Vidéos de la médiathèque (aperçu)
    `media-src ${list("'self'", 'blob:', media, api)}`,
    `connect-src ${list("'self'", api, dev && 'ws://localhost:*')}`,
    `frame-src 'none'`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
