/**
 * Adresse venue de l'URL (retour après connexion, page courante) : chemin de l'admin seulement. Elle est jugée une fois résolue
 * (« /.//hote » devient « //hote », une autre machine) et sous toutes ses formes décodées, comme le ferait un routeur.
 */
export function safeNext(v: string | null | undefined, fallback = '/'): string {
  if (!v || !v.startsWith('/')) return fallback;
  const base = 'https://wisal.invalid';
  const inside = (path: string) => {
    // Barre inverse, tabulation, retour à la ligne : lus comme « / » ou ignorés par les navigateurs
    if (/[\u0000-\u001f\u007f\\]/.test(path)) return false;
    const u = new URL(path, base);
    return u.origin === base && !u.pathname.startsWith('//');
  };
  try {
    if (!inside(v)) return fallback;
    let path = v.split(/[?#]/)[0]!;
    // Encodé une ou plusieurs fois (« %2F », « %252F ») ; un « % » isolé fait échouer le décodage, donc refuser
    for (let decoded = decodeURIComponent(path); decoded !== path; decoded = decodeURIComponent(path)) {
      if (!inside(decoded)) return fallback;
      path = decoded;
    }
  } catch {
    return fallback;
  }
  return v;
}
