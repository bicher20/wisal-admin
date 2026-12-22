import { describe, expect, it } from 'vitest';
import { mergePipelinePages, nextPipelineOffset, PIPELINE_PAGE_SIZE } from '@/lib/pipeline';
import { pageResult, pageResultWithTotal } from '@/lib/table';

const leads = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `l${from + i}` }));

describe('pipeline : chargement par pages', () => {
  it('propose la page suivante tant que le total n’est pas atteint', () => {
    const p1 = { items: leads(0, 100), total: 250 };
    expect(nextPipelineOffset(p1, [p1])).toBe(100);
    const p2 = { items: leads(100, 100), total: 250 };
    expect(nextPipelineOffset(p2, [p1, p2])).toBe(200);
    const p3 = { items: leads(200, 50), total: 250 };
    expect(nextPipelineOffset(p3, [p1, p2, p3])).toBeUndefined();
  });

  it('s’arrête pile au total, et sur une page incomplète', () => {
    const full = { items: leads(0, 100), total: 100 };
    expect(nextPipelineOffset(full, [full])).toBeUndefined();
    const short = { items: leads(0, 30), total: 30 };
    expect(nextPipelineOffset(short, [short])).toBeUndefined();
  });

  it('sans total (ancienne API) : tente la page suivante seulement si la page est pleine', () => {
    const p = { items: leads(0, PIPELINE_PAGE_SIZE) };
    expect(nextPipelineOffset(p, [p])).toBe(100);
    expect(nextPipelineOffset({ items: leads(0, 10) }, [{ items: leads(0, 10) }])).toBeUndefined();
  });

  it('fusionne sans doublon et calcule le reste à charger', () => {
    // Une demande arrivée entre deux chargements décale les offsets : l99 revient en tête de la page 2
    const merged = mergePipelinePages([
      { items: leads(0, 100), total: 250 },
      { items: [{ id: 'l99' }, ...leads(100, 99)], total: 251 },
    ]);
    expect(merged.items).toHaveLength(199);
    expect(new Set(merged.items.map((l) => l.id)).size).toBe(199);
    expect(merged.total).toBe(251);
    expect(merged.remaining).toBe(52);
  });

  it('aucune page : liste vide', () => {
    expect(mergePipelinePages(undefined)).toEqual({ items: [], total: 0, remaining: 0 });
    expect(mergePipelinePages([{ items: leads(0, 3) }])).toEqual({ items: leads(0, 3), total: 3, remaining: 0 });
  });
});

describe('liste CRM : vrai total', () => {
  it('utilise le total de l’API, sinon l’estimation des autres écrans', () => {
    expect(pageResultWithTotal({ items: leads(0, 20), total: 137 }, 1, 20)).toEqual({ data: leads(0, 20), success: true, total: 137 });
    expect(pageResultWithTotal({ items: leads(0, 20) }, 1, 20)).toEqual(pageResult(leads(0, 20), 1, 20));
    expect(pageResultWithTotal({ items: [], total: 0 }, 1, 20).total).toBe(0);
  });
});
