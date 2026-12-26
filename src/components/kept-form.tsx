'use client';

import { Alert, Button, type FormInstance } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { DraftOffer, dropUnknownCodes, isRecord, nameOf, RedoNotice, typedPaths } from '@/components/keep-draft';
import { ChangedElsewhere } from '@/lib/changes';
import { readDraft, registerCapture, removeDraft, screenLabel, thaw, type StoredDraft } from '@/lib/form-drafts';
import { at, isPlain, leaves, pathKey as key, plain, put, same, type Path } from '@/lib/fields';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { loaded, saved } from '@/lib/hooks';

/**
 * Saisie figée au moment de l'enregistrement, à poser sur `now` (la même fiche relue juste avant l'envoi, sous la forme du
 * formulaire) : rend la fiche complète à envoyer, ou null si rien n'a été saisi. Champ changé des deux côtés : `show` donne la
 * version relue à l'écran, dont l'avis la montre, et le refus nomme le champ.
 */
export type OntoFresh = <T extends object>(now: T, show: () => void) => T | null;

/** Champ, ou champs liés, dont la saisie est gardée ; `fields` : valeurs enregistrées. */
type Kept = { fields: { path: Path; value: unknown }[]; label?: string };
const idOf = (k: Kept) => k.fields.map((f) => key(f.path)).join('|');
/** Champs qui forment une seule valeur : { nom affiché: champs }. Jamais moitié d'une version, moitié d'une autre. */
export type Groups = Record<string, string[]>;
/** Chemins regroupés : un champ seul, ou tous ceux d'un groupe dont l'un est cité. */
function unitsOf(paths: Path[], groups: Groups): { paths: Path[]; label?: string }[] {
  const out: { paths: Path[]; label?: string }[] = [];
  for (const [label, members] of Object.entries(groups)) if (paths.some((p) => members.includes(key(p)))) out.push({ paths: members.map((m) => m.split('.')), label });
  const grouped = new Set(Object.values(groups).flat());
  return [...out, ...paths.filter((p) => !grouped.has(key(p))).map((p) => ({ paths: [p] }))];
}

/** Libellé affiché du champ, lu à l'écran (identifiant Ant Design : chemin du champ, précédé du nom du formulaire `name`, s'il en a un). */
function labelOf(path: Path, name: string): string | undefined {
  const id = path.join('_');
  const fields = [...document.querySelectorAll('form [id]')];
  const field = fields.find((e) => e.id === `${name}_${id}`) ?? fields.find((e) => e.id === id || e.id.endsWith(`_${id}`));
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

const NO_GROUPS: Groups = {};

/**
 * Formulaire d'une fiche rechargée pendant la saisie (photo ajoutée, statut changé, collègue…) : un champ que la personne
 * n'a pas touché suit la version enregistrée, un champ en cours de saisie est gardé. Si les deux ont changé, `notice` le dit,
 * avec la valeur enregistrée, et propose de la reprendre.
 *
 * `id` : fiche affichée. Un même écran peut en montrer plusieurs tour à tour (rubriques du référencement) : la saisie de
 * celle qu'on quitte est mise de côté et retrouvée au retour (`unsaved` : fiches concernées), et la réponse d'un envoi ne
 * touche que la fiche dont il est parti, même si une autre est à l'écran.
 * `labels` : nom d'un champ dont le libellé n'est pas à l'écran (liste). `groups` : champs qui ne se séparent pas (position).
 */
export function useKeptForm<V>(typedForm: FormInstance<V>, id: string, values: object | undefined, labels: Record<string, string> = {}, groups: Groups = NO_GROUPS) {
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
  /** Saisie d'avant une session expirée, proposée par l'avis. */
  const [found, setFound] = useState<StoredDraft | null>(null);
  const [redo, setRedo] = useState<string[]>([]);
  useEffect(
    () =>
      registerCapture(() => {
        if (!last.current) return [];
        const label = screenLabel();
        const together = Object.values(groups);
        const here = { id: last.current.id, values: form.getFieldsValue(true) as Record<string, unknown>, base: last.current.values as Record<string, unknown>, label, together };
        return [here, ...[...drafts.current].map(([other, d]) => ({ id: other, values: d.form as Record<string, unknown>, base: d.values as Record<string, unknown>, label, together }))];
      }),
    [form, groups],
  );
  const json = values && JSON.stringify(values);
  useEffect(() => {
    if (!json) return;
    const next: unknown = JSON.parse(json);
    const prev = last.current;
    last.current = { id, values: next };
    let reference = prev?.values;
    if (!prev || prev.id !== id) {
      setFound(readDraft(id));
      setRedo([]);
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
    const moved = leaves(reference, next).filter((p) => !same(at(reference, p), at(next, p)));
    for (const { paths, label } of unitsOf(moved, groups)) {
      const untouched = paths.every((p) => same(at(now, p), at(reference, p)));
      if (untouched || paths.every((p) => same(at(now, p), at(next, p)))) for (const p of paths) form.setFieldValue(p, at(next, p));
      else clashes.push({ fields: paths.map((path) => ({ path, value: at(next, path) })), label: label ?? labelOf(paths[0]!, id) });
    }
    // Un avis plus ancien ne reste que s'il dit toujours vrai : même valeur enregistrée, toujours différente de la saisie
    const holds = (k: Kept) => k.fields.every((f) => same(at(next, f.path), f.value)) && k.fields.some((f) => !same(at(now, f.path), f.value));
    setKept((old) => [...old.filter((o) => !clashes.some((c) => idOf(c) === idOf(o)) && holds(o)), ...clashes]);
  }, [form, id, json, groups]);

  /** Repose la saisie retrouvée sur la version actuelle ; un champ changé entre-temps par quelqu'un d'autre est signalé, comme d'habitude. */
  const takeFound = () => {
    if (!found || !last.current) return;
    const current = last.current.values;
    const typed = typedPaths(found);
    const records = typed.filter((p) => isRecord(at(found.values, p)));
    setRedo(records.map(nameOf));
    const units = unitsOf(typed.filter((p) => !records.includes(p)), groups);
    for (const p of units.flatMap((u) => u.paths)) form.setFieldValue(p, thaw(at(found.values, p)));
    const clashes = units.filter((u) => u.paths.some((p) => !same(at(current, p), at(found.base, p))) && u.paths.some((p) => !same(at(current, p), at(found.values, p))));
    setKept(clashes.map((u) => ({ fields: u.paths.map((path) => ({ path, value: at(current, path) })), label: u.label ?? labelOf(u.paths[0]!, id) })));
    dropUnknownCodes(form, units.flatMap((u) => u.paths), (names) => setRedo((old) => [...old, ...names]));
    dropFound();
  };
  const dropFound = () => {
    removeDraft(id);
    setFound(null);
  };

  /** Reprend la version enregistrée, partout ou sous les chemins donnés. */
  const replace = (under?: string[]) => {
    const within = (p: Path) => !under || under.some((u) => key(p) === u || key(p).startsWith(`${u}.`));
    if (last.current) for (const path of leaves(form.getFieldsValue(true), last.current.values)) if (within(path)) form.setFieldValue(path, at(last.current.values, path));
    setKept((old) => old.filter((k) => !k.fields.some((f) => within(f.path))));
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
    // Une autre saisie vient d'être enregistrée : l'ancienne n'a plus d'objet
    if (found) dropFound();
    if (last.current?.id === id) {
      const read = last.current.values;
      const now = form.getFieldsValue(true);
      const reference = structuredClone(isPlain(sent) ? sent : {});
      for (const path of leaves(before, read)) {
        if (!same(at(before, path), at(read, path)) && same(at(now, path), at(read, path))) put(reference, path, at(read, path));
      }
      last.current = { id, values: reference };
      setKept((old) => old.filter((k) => !known.some((o) => idOf(o) === idOf(k) && same(o.fields, k.fields))));
    } else {
      const draft = drafts.current.get(id);
      if (draft) {
        draft.values = sent;
        draft.kept = draft.kept.filter((k) => !known.some((o) => idOf(o) === idOf(k) && same(o.fields, k.fields)));
      }
      if (draft && leaves(sent, draft.form).every((p) => same(at(sent, p), at(draft.form, p)))) {
        drafts.current.delete(id);
        setUnsaved([...drafts.current.keys()]);
      }
    }
    return true;
  };
  /**
   * À appeler dès l'enregistrement : la fiche affichée peut changer pendant la relecture. `finished` : valeurs reçues par
   * `onFinish`, à passer si le formulaire a des dates (texte mis en forme ; le formulaire, lui, garde des objets date).
   */
  const edit = (finished: object = {}): OntoFresh => {
    const opened = last.current?.values;
    const typed = plain(form.getFieldsValue(true)) as Record<string, unknown>;
    for (const p of leaves(finished, undefined)) if (p.length && at(finished, p) !== undefined) put(typed, p, at(finished, p));
    const units = unitsOf(leaves(opened, typed).filter((p) => p.length && !same(at(opened, p), at(typed, p))), groups).map((u) => ({ ...u, label: u.label ?? labelOf(u.paths[0]!, id) ?? labels[u.paths[0]![0]!] ?? 'Un champ' }));
    const onto: OntoFresh = (now, show) => {
      loaded(opened); // fiche jamais chargée : rien à comparer, un formulaire vide écraserait tout
      if (!units.length) return null;
      const clash = units.filter((u) => u.paths.some((p) => !same(at(now, p), at(opened, p))) && u.paths.some((p) => !same(at(now, p), at(typed, p))));
      if (clash.length) {
        show();
        throw new ChangedElsewhere([...new Set(clash.map((u) => u.label))], now, 'Sa version est indiquée au-dessus du formulaire : reprenez-la, ou enregistrez de nouveau pour garder la vôtre.');
      }
      const merged = plain(now) as Record<string, unknown>;
      for (const p of units.flatMap((u) => u.paths)) put(merged, p, at(typed, p));
      return merged as typeof now;
    };
    // Deux envois de la même saisie se reconnaissent (useAction)
    return Object.assign(onto, { signature: JSON.stringify(typed) });
  };
  /** `show` : affichage propre à l'écran d'une valeur qui ne se résume pas en texte (liens d'un menu), par nom de champ. */
  const notice = (names: Names = {}, show: Record<string, (value: unknown) => React.ReactNode> = {}) => (
    <>
      {found && <DraftOffer draft={found} onTake={takeFound} onDrop={dropFound} />}
      <RedoNotice names={redo} />
      {conflicts(names, show)}
    </>
  );
  const conflicts = (names: Names, show: Record<string, (value: unknown) => React.ReactNode>) => kept.length > 0 && (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      data-testid="saisie-gardee"
      title="Fiche modifiée ailleurs pendant votre saisie : votre texte est gardé"
      description={
        <>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {kept.map((k) => {
              const { path, value } = k.fields[0]!;
              // Champs liés : valeurs à la suite, sans les codes ni les cases
              const text = k.fields.length > 1 ? k.fields.map((f) => f.value).filter((x) => typeof x === 'number').join(', ') || 'vide' : short(readable(value, names[key(path)]));
              return (
                <li key={idOf(k)}>
                  {k.label ?? labels[path[0]!] ?? 'Un champ'}
                  {show[key(path)] ? <> — version enregistrée : {show[key(path)]!(value)}</> : text ? ` — version enregistrée : ${text}` : ''}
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
            for (const f of kept.flatMap((k) => k.fields)) form.setFieldValue(f.path, f.value);
            setKept([]);
          }}
        >
          Prendre la version enregistrée
        </Button>
      }
    />
  );
  return { notice, edit, save, replace, replacing, unsaved };
}
