/**
 * Les listes de l'API renvoient une page sans total : on annonce une page de plus tant que la page est pleine,
 * ce qui permet une pagination « suivant / précédent » honnête dans ProTable.
 */
export function pageResult<T>(items: T[], current: number, pageSize: number) {
  const offset = (current - 1) * pageSize;
  return { data: items, success: true, total: offset + items.length + (items.length === pageSize ? 1 : 0) };
}

export function pageQuery(params: { current?: number; pageSize?: number }) {
  const pageSize = params.pageSize ?? 20;
  const current = params.current ?? 1;
  return { limit: pageSize, offset: (current - 1) * pageSize, current, pageSize };
}
