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

function nameOf(path: string[]): string {
  const id = path.join('_');
  const field = [...document.querySelectorAll('form [id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  return field?.closest('.ant-form-item')?.querySelector('label')?.textContent?.replace(/\s*\(facultatif\)\s*$/i, '').trim() || path[0]!;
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
    const paths = typedPaths(found);
    setMoved(paths.filter((p) => !same(at(now, p), at(found.base, p)) && !same(at(now, p), at(found.values, p))).map(nameOf));
    for (const p of paths) form.setFieldValue(p, thaw(at(found.values, p)));
    drop();
  };
  const drop = () => {
    removeDraft(id);
    setFound(null);
  };
  return (
    <>
      {found && kept && <DraftOffer draft={found} onTake={take} onDrop={drop} />}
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
