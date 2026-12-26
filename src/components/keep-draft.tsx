'use client';

import { ModalForm as ProModalForm, type ModalFormProps } from '@ant-design/pro-components';
import { Alert, Button, Form, Space, type FormInstance } from 'antd';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { at, leaves, same } from '@/lib/fields';
import { draftsVersion, freeze, hasDraft, listDrafts, readDraft, registerCapture, removeDraft, removeDraftKey, screenLabel, subscribeDrafts, thaw, type StoredDraft } from '@/lib/form-drafts';
import { fmtDateTime } from '@/lib/format';

type Values = Record<string, unknown>;

/** Proposition de reprise : la saisie n'est jamais posée d'office. */
export function DraftOffer({ draft, onTake, onDrop }: { draft: StoredDraft; onTake: () => void; onDrop: () => void }) {
  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      data-testid="saisie-retrouvee"
      title={`Saisie retrouvée (${fmtDateTime(new Date(draft.at).toISOString())})`}
      description="Votre session a expiré avant l’enregistrement. Rien n’est enregistré tant que vous ne validez pas ce formulaire. Un fichier choisi est à remettre."
      action={
        <Space>
          <Button size="small" type="primary" onClick={onTake}>
            Reprendre ma saisie
          </Button>
          <Button size="small" onClick={onDrop}>
            Effacer
          </Button>
        </Space>
      }
    />
  );
}

/** Champs tapés dans la saisie gardée (les autres suivent la version actuelle). */
export const typedPaths = (d: StoredDraft) => leaves(d.base, d.values).filter((p) => p.length && !same(at(d.base, p), at(d.values, p)));

export function nameOf(path: string[]): string {
  const id = path.join('_');
  const field = [...document.querySelectorAll('form [id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  return field?.closest('.ant-form-item')?.querySelector('label')?.textContent?.replace(/\s*\(facultatif\)\s*$/i, '').trim() || path[0]!;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Élément choisi dans une liste du serveur (compte, structure, partenaire…) : son nom n'est pas gardé, et il a pu cesser d'être proposé. */
export const isRecord = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 && v.every((x) => typeof x === 'string' && UUID.test(x)) : typeof v === 'string' && UUID.test(v));

/** Code remis que sa liste ne propose plus : elle l'affiche tel quel, faute de libellé. */
function rawCodes(path: string[], value: unknown): string[] {
  const id = path.join('_');
  const field = [...document.querySelectorAll('form [id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  const list = field?.closest('.ant-select');
  if (!list) return [];
  const shown = new Set([...list.querySelectorAll('[class*="ant-select-selection-item"], [class*="ant-select-content"]')].map((e) => e.textContent?.trim()));
  return [value].flat().filter((v): v is string => typeof v === 'string' && /^[a-z0-9]+([_-][a-z0-9]+)*$/.test(v) && shown.has(v));
}

/** Après la reprise, une fois l'écran à jour : les codes sans libellé sont retirés ; `redo` reçoit le nom des champs à refaire. */
export function dropUnknownCodes(form: FormInstance, paths: string[][], redo: (names: string[]) => void) {
  setTimeout(() => {
    const names: string[] = [];
    for (const p of paths) {
      const value: unknown = form.getFieldValue(p);
      const gone = rawCodes(p, value);
      if (!gone.length) continue;
      names.push(nameOf(p));
      form.setFieldValue(p, Array.isArray(value) ? value.filter((v) => !gone.includes(v as string)) : undefined);
    }
    if (names.length) redo(names);
  }, 100);
}

export function RedoNotice({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <Alert type="warning" showIcon style={{ marginBottom: 16 }} data-testid="choix-a-refaire" title={`À choisir de nouveau : ${[...new Set(names)].map((n) => `« ${n} »`).join(', ')}`} description="Ces choix ne sont pas repris : la liste a pu changer depuis." />;
}

/**
 * À placer dans un formulaire (fenêtre, création, éditeur) : garde sa saisie si la session expire et la propose au retour.
 * Après un enregistrement réussi, appeler `removeDraft(id)` : l'offre disparaît.
 * `id` : ce que le formulaire modifie, propre à la page. `baseline` : valeurs avant saisie, quand elles arrivent après l'affichage.
 */
export function KeepDraft({ id, label, form: given, baseline }: { id: string; label?: string; form?: FormInstance; baseline?: () => Values | null }) {
  const around = Form.useFormInstance() as FormInstance | undefined;
  const form = given ?? around;
  const first = useRef<Values>({});
  const [found, setFound] = useState(() => readDraft(id));
  const kept = useSyncExternalStore(subscribeDrafts, () => hasDraft(id), () => false);
  const [moved, setMoved] = useState<string[]>([]);
  const [redo, setRedo] = useState<string[]>([]);
  const before = useRef(baseline);
  useEffect(() => {
    before.current = baseline;
  });
  useEffect(() => {
    if (!form) return;
    const current = () => (freeze(form.getFieldsValue(true)) ?? {}) as Values;
    first.current = current();
    return registerCapture(() => {
      const base = before.current ? before.current() : first.current;
      return base ? [{ id, values: current(), base, label: label ?? screenLabel() }] : [];
    });
  }, [form, id, label]);
  const take = () => {
    if (!found || !form) return;
    const now = (freeze((before.current ? before.current() : null) ?? first.current) ?? {}) as Values;
    const typed = typedPaths(found);
    const records = typed.filter((p) => isRecord(at(found.values, p)));
    const paths = typed.filter((p) => !records.includes(p));
    setRedo(records.map(nameOf));
    // Le choix de la fiche modifiée reste ; un choix proposé d'office (« en son nom ») est vidé, il n'est pas celui de la personne
    for (const p of records) if (!isRecord(form.getFieldValue(p))) form.setFieldValue(p, undefined);
    setMoved(paths.filter((p) => !same(at(now, p), at(found.base, p)) && !same(at(now, p), at(found.values, p))).map(nameOf));
    for (const p of paths) form.setFieldValue(p, thaw(at(found.values, p)));
    dropUnknownCodes(form, paths, (names) => setRedo((old) => [...old, ...names]));
    drop();
  };
  const drop = () => {
    removeDraft(id);
    setFound(null);
  };
  return (
    <>
      {found && kept && <DraftOffer draft={found} onTake={take} onDrop={drop} />}
      <RedoNotice names={redo} />
      {moved.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={`${moved.map((m) => `« ${m} »`).join(', ')} a changé entre-temps`} description="Votre saisie est à l’écran : si vous enregistrez, elle remplace la version actuelle." />}
    </>
  );
}

/** Fenêtre de formulaire de ProComponents, dont la saisie survit à une session expirée, jusqu'à un enregistrement réussi. `draftId` si ni le titre ni
 * `initialValues.id` ne désignent la fiche, ou la liste où elle est créée. `draftLabel` si le titre nomme une personne. */
export function ModalForm<T = Values, U = Values>({ draftId, draftLabel, children, ...props }: ModalFormProps<T, U> & { draftId?: string; draftLabel?: string }) {
  const title = typeof props.title === 'string' ? props.title : 'Formulaire';
  const record = draftId ?? (props.initialValues as { id?: string } | undefined)?.id;
  // Le titre cite souvent un nom, qui peut changer entre-temps : avec un identifiant, seul son premier mot compte (« Modifier », « Nouvelle »)
  const id = record ? `${title.split(' ')[0]}#${record}` : title;
  const onFinish = props.onFinish && (async (v: T) => {
    const done = await props.onFinish!(v);
    if (done) removeDraft(id);
    return done;
  });
  return (
    <ProModalForm<T, U> {...(props as ModalFormProps<T, U>)} onFinish={onFinish}>
      <KeepDraft id={id} label={draftLabel ?? title} />
      {children as React.ReactNode}
    </ProModalForm>
  );
}

/** Saisies gardées de cet onglet, avec la page où les reprendre. */
export function DraftsBanner() {
  useSyncExternalStore(subscribeDrafts, draftsVersion, () => 0);
  const drafts = listDrafts();
  if (!drafts.length) return null;
  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      data-testid="saisies-gardees"
      title="Votre session a expiré : une saisie non enregistrée vous attend"
      description={
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>
          {drafts.map(({ key, draft }) => (
            <li key={key}>
              <Link href={draft.url}>{draft.label}</Link> ({fmtDateTime(new Date(draft.at).toISOString())}) : rouvrez cette fiche ou cette fenêtre, puis « Reprendre ma saisie ».{' '}
              <Button size="small" type="link" onClick={() => removeDraftKey(key)}>
                Oublier
              </Button>
            </li>
          ))}
        </ul>
      }
    />
  );
}
