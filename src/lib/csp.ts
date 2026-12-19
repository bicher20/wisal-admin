/**
 * Politique de sécurité du contenu (CSP) du back-office — audit sécurité du 18/12/2026.
 * Scripts : uniquement ceux portant le nonce de la requête ('strict-dynamic' : ils peuvent charger les modules de Next.js).
 * Un script injecté (XSS) ne connaît pas le nonce et ne s'exécute pas. Styles en ligne autorisés (Ant Design, CSS-in-JS).
 * Connexions réseau : l'API, le serveur de tuiles de la carte Wisal et Google Maps (carte à épingle, ADMIN-CRUD-2) ;
 * images : l'admin, les médias publics, les tuiles et Google Maps. Le script Google Maps est chargé par un script
 * à nonce ('strict-dynamic') : aucune source de script ajoutée.
 */
const origin = (u: string | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
};

/** Serveur de tuiles : variable dédiée, sinon le sous-domaine « tiles. » du domaine de l'API (api.wisal.ma → tiles.wisal.ma). */
function tilesOrigin(tilesUrl: string | undefined, api: string | null): string | null {
  const t = origin(tilesUrl);
  if (t) return t;
  if (!api) return null;
  const u = new URL(api);
  return u.hostname.startsWith('api.') ? `${u.protocol}//tiles.${u.hostname.slice(4)}` : null;
}

const GOOGLE_MAPS = { connect: ['https://*.googleapis.com', 'https://*.gstatic.com'], img: ['https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.google.com'] };

export function buildAdminCsp(nonce: string, opts: { apiUrl?: string | undefined; mediaUrl?: string | undefined; tilesUrl?: string | undefined; dev?: boolean }): string {
  const api = origin(opts.apiUrl);
  const media = origin(opts.mediaUrl);
  const tiles = tilesOrigin(opts.tilesUrl, api);
  const dev = opts.dev ?? false;
  const list = (...v: (string | null | false)[]) => [...new Set(v.filter((x): x is string => Boolean(x)))].join(' ');
  return [
    `default-src 'self'`,
    `script-src ${list("'self'", `'nonce-${nonce}'`, "'strict-dynamic'", dev && "'unsafe-eval'")}`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
    `img-src ${list("'self'", 'data:', 'blob:', media, api, tiles, ...GOOGLE_MAPS.img)}`,
    `font-src 'self' data: https://fonts.gstatic.com`,
    // Vidéos de la médiathèque (aperçu)
    `media-src ${list("'self'", 'blob:', media, api)}`,
    `connect-src ${list("'self'", api, tiles, ...GOOGLE_MAPS.connect, dev && 'ws://localhost:*', dev && 'http://localhost:*')}`,
    `frame-src 'none'`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
