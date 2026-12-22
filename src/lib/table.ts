/**
 * Les listes de l'API renvoient une page sans total : on annonce une page de plus tant que la page est pleine,
 * ce qui permet une pagination « suivant / précédent » honnête dans ProTable.
 */
export function pageResult<T>(items: T[], current: number, pageSize: number) {
  const offset = (current - 1) * pageSize;
  return { data: items, success: true, total: offset + items.length + (items.length === pageSize ? 1 : 0) };
}

/**
 * Liste dont l'API renvoie le vrai total (`{ items, total }`, ex. CRM depuis le 22/12/2026) : pagination exacte.
 * Si le total est absent (API plus ancienne), repli sur l'estimation de pageResult.
 */
export function pageResultWithTotal<T>(res: { items: T[]; total?: number | null }, current: number, pageSize: number) {
  return typeof res.total === 'number' ? { data: res.items, success: true, total: res.total } : pageResult(res.items, current, pageSize);
}

export function pageQuery(params: { current?: number; pageSize?: number }) {
  const pageSize = params.pageSize ?? 20;
  const current = params.current ?? 1;
  return { limit: pageSize, offset: (current - 1) * pageSize, current, pageSize };
}
