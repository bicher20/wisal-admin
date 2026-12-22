/**
 * Pagination du pipeline CRM (22/12/2026) : l'API renvoie `{ items, total }` par pages de 100 au plus ;
 * le pipeline charge la première page puis la suite à la demande (« Charger plus », pagination par `offset`).
 * Logique pure, testée dans src/__tests__/pipeline.test.ts.
 */
export const PIPELINE_PAGE_SIZE = 100;

export type PipelinePage<T> = { items: T[]; total?: number | null };

/** Offset de la page suivante, ou undefined s'il n'y a plus rien à charger. */
export function nextPipelineOffset<T>(lastPage: PipelinePage<T>, allPages: PipelinePage<T>[], pageSize = PIPELINE_PAGE_SIZE): number | undefined {
  const loaded = allPages.reduce((n, p) => n + p.items.length, 0);
  // Page incomplète : fin de liste, quel que soit le total annoncé
  if (lastPage.items.length < pageSize) return undefined;
  // Total connu : on s'arrête quand tout est chargé ; total absent (ancienne API) : on tente la page suivante
  if (typeof lastPage.total === 'number' && loaded >= lastPage.total) return undefined;
  return loaded;
}

/**
 * Fusionne les pages chargées : sans doublon (une demande arrivée entre deux pages décale les offsets),
 * avec le total le plus récent et le nombre de demandes non encore chargées.
 */
export function mergePipelinePages<T extends { id: string }>(pages: PipelinePage<T>[] | undefined): { items: T[]; total: number; remaining: number } {
  const seen = new Set<string>();
  const items: T[] = [];
  for (const p of pages ?? []) {
    for (const it of p.items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
  }
  const last = pages?.[pages.length - 1];
  const total = typeof last?.total === 'number' ? Math.max(last.total, items.length) : items.length;
  return { items, total, remaining: Math.max(0, total - items.length) };
}
