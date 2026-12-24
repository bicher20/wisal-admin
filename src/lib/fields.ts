/** Champs d'un formulaire désignés par leur chemin : comparaison, lecture, écriture. */
export type Path = string[];
export const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;
export const at = (o: unknown, path: Path): unknown => path.reduce<unknown>((x, k) => (isPlain(x) ? x[k] : undefined), o);
/** Écrit une valeur au bout d'un chemin (objets intermédiaires créés au besoin). */
export function put(o: Record<string, unknown>, path: Path, value: unknown) {
  let x = o;
  for (const k of path.slice(0, -1)) x = (isPlain(x[k]) ? x[k] : (x[k] = {})) as Record<string, unknown>;
  x[path.at(-1)!] = value;
}
/** Vide, null et absent sont la même chose pour un champ. */
const norm = (v: unknown) => JSON.stringify(v === '' || v === null ? undefined : v) ?? '';
export const same = (a: unknown, b: unknown) => norm(a) === norm(b);

/** Chemins de tous les champs de l'un ou l'autre objet (une liste compte pour un seul champ). */
export function leaves(a: unknown, b: unknown, path: Path = []): Path[] {
  if (!isPlain(a) && !isPlain(b)) return [path];
  const keys = new Set([...Object.keys(isPlain(a) ? a : {}), ...Object.keys(isPlain(b) ? b : {})]);
  return [...keys].flatMap((k) => leaves(at(a, [k]), at(b, [k]), [...path, k]));
}
export const pathKey = (p: Path) => p.join('.');
export const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
