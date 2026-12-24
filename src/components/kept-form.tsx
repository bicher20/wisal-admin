'use client';

import { Alert, Button, type FormInstance } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { saved } from '@/lib/hooks';

type Path = string[];
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;
const at = (o: unknown, path: Path): unknown => path.reduce<unknown>((x, k) => (isPlain(x) ? x[k] : undefined), o);
/** Écrit une valeur au bout d'un chemin (objets intermédiaires créés au besoin). */
function put(o: Record<string, unknown>, path: Path, value: unknown) {
  let x = o;
  for (const k of path.slice(0, -1)) x = (isPlain(x[k]) ? x[k] : (x[k] = {})) as Record<string, unknown>;
  x[path.at(-1)!] = value;
}
/** Vide, null et absent sont la même chose pour un champ. */
const norm = (v: unknown) => JSON.stringify(v === '' || v === null ? undefined : v) ?? '';
const same = (a: unknown, b: unknown) => norm(a) === norm(b);

/** Chemins de tous les champs de l'un ou l'autre objet (une liste compte pour un seul champ). */
function leaves(a: unknown, b: unknown, path: Path = []): Path[] {
  if (!isPlain(a) && !isPlain(b)) return [path];
  const keys = new Set([...Object.keys(isPlain(a) ? a : {}), ...Object.keys(isPlain(b) ? b : {})]);
  return [...keys].flatMap((k) => leaves(at(a, [k]), at(b, [k]), [...path, k]));
}

type Kept = { path: Path; value: unknown; label?: string };

/** Libellé affiché du champ, lu à l'écran (identifiant Ant Design : chemin du champ, précédé du nom du formulaire). */
function labelOf(path: Path): string | undefined {
  const id = path.join('_');
  const field = [...document.querySelectorAll('form [id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  return field?.closest('.ant-form-item')?.querySelector('label')?.textContent?.replace(/\s*\(facultatif\)\s*$/i, '').trim() || undefined;
}

/** Noms à afficher pour les codes d'un champ : { champ: { code: libellé } }. */
export type Names = Record<string, Record<string, string> | undefined>;

/** Valeur lisible : libellé d'un code, date au format français, texte sans balises ; null si elle ne se résume pas. */
function readable(v: unknown, names: Record<string, string> = {}): string | null {
  if (v === undefined || v === null || v === '') return 'vide';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) {
    if (!v.length) return 'vide';
    return v.every((x) => typeof x === 'string' || typeof x === 'number') ? v.map((x) => names[String(x)] ?? String(x)).join(', ') : null;
  }
  if (typeof v === 'object') return null;
  const s = String(v);
  if (names[s]) return names[s];
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return fmtDate(s);
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(s)) return fmtDateTime(s);
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
const short = (s: string | null) => s && (s.length > 120 ? `${s.slice(0, 120)}…` : s);
const key = (p: Path) => p.join('.');
const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v));

/**
 * Formulaire d'une fiche rechargée pendant la saisie (photo ajoutée, statut changé, collègue…) : un champ que la personne
 * n'a pas touché suit la version enregistrée, un champ en cours de saisie est gardé. Si les deux ont changé, `notice` le dit,
 * avec la valeur enregistrée, et propose de la reprendre.
 *
 * `id` : fiche affichée. Un même écran peut en montrer plusieurs tour à tour (rubriques du référencement) : la saisie de
 * celle qu'on quitte est mise de côté et retrouvée au retour (`unsaved` : fiches concernées), et la réponse d'un envoi ne
 * touche que la fiche dont il est parti, même si une autre est à l'écran.
 * `labels` : nom d'un champ dont le libellé n'est pas à l'écran (liste).
 */
export function useKeptForm<V>(typedForm: FormInstance<V>, id: string, values: object | undefined, labels: Record<string, string> = {}) {
  const form = typedForm as unknown as FormInstance;
  /** Fiche affichée et dernière version enregistrée connue : ce qui en diffère dans le formulaire est une saisie. */
  const last = useRef<{ id: string; values: unknown } | null>(null);
  /** Saisies mises de côté : le formulaire quitté, la version enregistrée d'alors et l'avis affiché. */
  const drafts = useRef(new Map<string, { form: unknown; values: unknown; kept: Kept[] }>());
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const [kept, setKept] = useState<Kept[]>([]);
  /** Avis à l'écran, lisible par l'effet qui suit sans le relancer. */
  const shown = useRef(kept);
  useEffect(() => {
    shown.current = kept;
  }, [kept]);
  const json = values && JSON.stringify(values);
  useEffect(() => {
    if (!json) return;
    const next: unknown = JSON.parse(json);
    const prev = last.current;
    last.current = { id, values: next };
    let reference = prev?.values;
    if (!prev || prev.id !== id) {
      if (prev) {
        const left = plain(form.getFieldsValue(true));
        if (leaves(prev.values, left).some((p) => !same(at(prev.values, p), at(left, p)))) drafts.current.set(prev.id, { form: left, values: prev.values, kept: shown.current });
      }
      const draft = drafts.current.get(id);
      drafts.current.delete(id);
      setUnsaved([...drafts.current.keys()]);
      form.resetFields();
      form.setFieldsValue((draft?.form ?? next) as Record<string, unknown>);
      setKept(draft?.kept ?? []);
      if (!draft) return;
      reference = draft.values;
    }
    const now = form.getFieldsValue(true);
    const clashes: Kept[] = [];
    for (const path of leaves(reference, next)) {
      const value = at(next, path);
      if (same(at(reference, path), value)) continue;
      const typed = at(now, path);
      if (same(typed, at(reference, path)) || same(typed, value)) form.setFieldValue(path, value);
      else clashes.push({ path, value, label: labelOf(path) });
    }
    // Un avis plus ancien ne reste que s'il dit toujours vrai : même valeur enregistrée, toujours différente de la saisie
    setKept((old) => [...old.filter((o) => !clashes.some((c) => key(c.path) === key(o.path)) && same(at(next, o.path), o.value) && !same(at(now, o.path), o.value)), ...clashes]);
  }, [form, id, json]);

  /** Reprend la version enregistrée, partout ou sous les chemins donnés. */
  const replace = (under?: string[]) => {
    const within = (p: Path) => !under || under.some((u) => key(p) === u || key(p).startsWith(`${u}.`));
    if (last.current) for (const path of leaves(form.getFieldsValue(true), last.current.values)) if (within(path)) form.setFieldValue(path, at(last.current.values, path));
    setKept((old) => old.filter((k) => !within(k.path)));
  };
  /**
   * Action qui remplace la saisie (texte par défaut, ancienne version, abandon) : la version enregistrée est reprise une fois
   * l'action faite, sur la fiche d'où elle est partie seulement. En échec, rien ne bouge.
   */
  const replacing = async <T,>(write: () => Promise<T>, under?: string[]): Promise<T> => {
    const result = await write();
    if (last.current?.id === id) replace(under);
    else if (drafts.current.delete(id)) setUnsaved([...drafts.current.keys()]);
    return result;
  };
  /**
   * Enregistrement : ce qui est parti devient la version de référence ; ce qui est tapé pendant l'envoi reste une saisie.
   * Un champ relu pendant l'envoi et non touché garde la version relue pour référence : la relecture qui suit dira laquelle
   * des deux l'a emporté, et l'écran la suivra.
   */
  const save = async (write: Promise<unknown>): Promise<boolean> => {
    const sent = plain(form.getFieldsValue(true));
    const before = last.current?.values;
    const known = kept;
    const ok = await saved(write);
    if (!ok) return false;
    if (last.current?.id === id) {
      const read = last.current.values;
      const now = form.getFieldsValue(true);
      const reference = structuredClone(isPlain(sent) ? sent : {});
      for (const path of leaves(before, read)) {
        if (!same(at(before, path), at(read, path)) && same(at(now, path), at(read, path))) put(reference, path, at(read, path));
      }
      last.current = { id, values: reference };
      setKept((old) => old.filter((k) => !known.some((o) => key(o.path) === key(k.path) && same(o.value, k.value))));
    } else {
      const draft = drafts.current.get(id);
      if (draft) {
        draft.values = sent;
        draft.kept = draft.kept.filter((k) => !known.some((o) => key(o.path) === key(k.path) && same(o.value, k.value)));
      }
      if (draft && leaves(sent, draft.form).every((p) => same(at(sent, p), at(draft.form, p)))) {
        drafts.current.delete(id);
        setUnsaved([...drafts.current.keys()]);
      }
    }
    return true;
  };
  const notice = (names: Names = {}) => kept.length > 0 && (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      data-testid="saisie-gardee"
      title="Fiche modifiée ailleurs pendant votre saisie : votre texte est gardé"
      description={
        <>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {kept.map(({ path, value, label }) => {
              const text = short(readable(value, names[key(path)]));
              return (
                <li key={key(path)}>
                  {label ?? labels[path[0]!] ?? 'Un champ'}
                  {text ? ` — version enregistrée : ${text}` : ''}
                </li>
              );
            })}
          </ul>
          Si vous enregistrez, vos valeurs remplacent celles-ci.
        </>
      }
      action={
        <Button
          size="small"
          onClick={() => {
            for (const k of kept) form.setFieldValue(k.path, k.value);
            setKept([]);
          }}
        >
          Prendre la version enregistrée
        </Button>
      }
    />
  );
  return { notice, save, replace, replacing, unsaved };
}
