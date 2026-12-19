/**
 * Style de la carte hébergée : les URL relatives du style (tuiles PMTiles, polices, pictogrammes)
 * sont résolues par rapport au serveur de tuiles, pas par rapport à la page du site.
 */
type Style = { glyphs?: string; sprite?: string | { id: string; url: string }[]; sources?: Record<string, { url?: string; tiles?: string[]; [k: string]: unknown }>; [k: string]: unknown };

function abs(u: string, base: string): string {
  // Gabarits {fontstack}/{range} : les accolades doivent survivre à la résolution d'URL
  return new URL(u, base.endsWith('/') ? base : `${base}/`).toString().replace(/%7B/g, '{').replace(/%7D/g, '}');
}

export function resolveStyle<T extends Style>(style: T, tilesBase: string): T {
  const out: Style = { ...style };
  if (out.glyphs) out.glyphs = abs(out.glyphs, tilesBase);
  if (typeof out.sprite === 'string') out.sprite = abs(out.sprite, tilesBase);
  else if (Array.isArray(out.sprite)) out.sprite = out.sprite.map((s) => ({ ...s, url: abs(s.url, tilesBase) }));
  if (out.sources) {
    out.sources = Object.fromEntries(
      Object.entries(out.sources).map(([k, src]) => {
        const next = { ...src };
        if (typeof src.url === 'string') {
          next.url = src.url.startsWith('pmtiles://') ? `pmtiles://${abs(src.url.slice('pmtiles://'.length), tilesBase)}` : abs(src.url, tilesBase);
        }
        if (Array.isArray(src.tiles)) next.tiles = src.tiles.map((t) => abs(t, tilesBase));
        return [k, next];
      }),
    );
  }
  return out as T;
}

export function styleUrl(tilesBase: string, style = 'style.json'): string {
  return abs(style, tilesBase);
}
