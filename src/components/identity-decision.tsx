'use client';

import { Alert, App, Button, Input, Space, Tag } from 'antd';
import { useState } from 'react';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { at, same } from '@/lib/fields';
import { useAction } from '@/lib/hooks';

type Row = { id: string; updatedAt?: string };
type Change = { label: string; before: string; after: string };
type Decision<T> = { row: T; decision: 'approve' | 'reject'; reason?: string };
const PAGE = 100;

/** File de structures à vérifier, lue en entier : la fiche peut avoir changé de page entre-temps. */
export async function pendingOrganizations<T extends { id: string }>(id: string, type?: string): Promise<T[]> {
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api<{ items: T[] }>('/api/admin/organizations', { query: { status: 'pending', type, limit: PAGE, offset } });
    if (items.length < PAGE || items.some((x) => x.id === id)) return items;
  }
}

/**
 * Décision sur une identité (badge « vérifié ») : elle porte sur ce qui est affiché. La fiche est relue juste avant ; si elle a changé,
 * rien ne part, l'ancienne et la nouvelle valeur sont montrées, et la liste est rechargée. `updatedAt` part quand l'API le donne : un
 * changement fait dans l'instant est alors refusé par elle (409), et montré de la même façon.
 */
export function useIdentityDecision<T extends Row>(o: { read: (id: string) => Promise<T[]>; path: (id: string) => string; labels: Record<string, string>; show?: Record<string, Record<string, string>>; name: (x: T) => string; reload: () => void }) {
  const [changed, setChanged] = useState<{ name: string; changes: Change[] } | null>(null);
  const text = (k: string, v: unknown) => (v === null || v === undefined || v === '' ? 'vide' : (o.show?.[k]?.[String(v)] ?? String(v)));
  const compare = (row: T, now: T) => Object.keys(o.labels).filter((k) => !same(at(row, [k]), at(now, [k]))).map((k) => ({ label: o.labels[k]!, before: text(k, at(row, [k])), after: text(k, at(now, [k])) }));
  const refuse = (row: T, now: T) => {
    setChanged({ name: o.name(row), changes: compare(row, now) });
    throw new ApiError(409, 'IDENTITY_CHANGED', 'Rien n’a été décidé : cette fiche a changé depuis son affichage. Relisez-la, puis décidez.');
  };
  const reread = async (row: T) => {
    const now = (await o.read(row.id)).find((x) => x.id === row.id);
    if (!now) throw new ApiError(409, 'IDENTITY_GONE', 'Rien n’a été décidé : cette fiche n’est plus à traiter (décision déjà prise, ou demande retirée). La liste est actualisée.');
    return now;
  };
  const decide = useAction(
    async ({ row, decision, reason }: Decision<T>) => {
      const now = await reread(row);
      if (compare(row, now).length || (row.updatedAt && row.updatedAt !== now.updatedAt)) refuse(row, now);
      const body = { decision, ...(reason ? { reason } : {}) };
      try {
        return await (row.updatedAt ? apiWithNewFields(o.path(row.id), { body: { ...body, updatedAt: row.updatedAt } }, ['updatedAt']) : api(o.path(row.id), { body }));
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409 || !e.code.includes('CHANGED')) throw e;
        return refuse(row, await reread(row));
      }
    },
    {
      success: 'Décision enregistrée',
      invalidate: [['overview']],
      onSuccess: () => {
        setChanged(null);
        o.reload();
      },
      onError: (e) => {
        if (e instanceof ApiError && e.status === 409) o.reload();
      },
    },
  );
  /** Fiche changée ou déjà traitée : la fenêtre du motif se ferme, l'avis est derrière. Une panne la laisse ouverte, motif compris. */
  const reject = (row: T, reason: string) =>
    decide.mutateAsync({ row, decision: 'reject', reason }).catch((e: unknown) => {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
    });
  const notice = changed && (
    <Alert
      type="warning"
      showIcon
      closable={{ onClose: () => setChanged(null) }}
      style={{ marginBottom: 16 }}
      data-testid="identite-changee"
      title={`« ${changed.name} » a changé depuis son affichage : rien n’a été décidé`}
      description={
        changed.changes.length ? (
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {changed.changes.map((c) => (
              <li key={c.label}>
                {c.label} : <del>{c.before}</del> → <strong>{c.after}</strong>
              </li>
            ))}
          </ul>
        ) : (
          'Une information non affichée ici a changé. La liste est à jour : relisez, puis décidez.'
        )
      }
    />
  );
  return { approve: (row: T) => decide.mutate({ row, decision: 'approve' }), reject, notice, pending: decide.isPending };
}

/** Identité vérifiée puis changée par la personne : l'ancienne et la nouvelle valeur, avant toute décision. Rien pour une première demande. */
export function VerifiedBefore<T extends object>({ row, previous, labels, show = {} }: { row: T; previous: object | null | undefined; labels: Record<string, string>; show?: Record<string, Record<string, string>> }) {
  if (!previous) return null;
  const text = (k: string, v: unknown) => (v === null || v === undefined || v === '' ? 'vide' : (show[k]?.[String(v)] ?? String(v)));
  const changes = Object.keys(labels).filter((k) => k in previous && !same(at(previous, [k]), at(row, [k])));
  return (
    <div data-testid="identite-avant" style={{ fontSize: 12 }}>
      <Tag color="warning">Déjà vérifiée, puis modifiée</Tag>
      {changes.map((k) => (
        <div key={k}>
          {labels[k]} : <del>{text(k, at(previous, [k]))}</del> → <strong>{text(k, at(row, [k]))}</strong>
        </div>
      ))}
    </div>
  );
}

/** « Valider » et « Refuser » d'une ligne ; motif du refus obligatoire, envoyé à l'intéressé. */
export function DecisionButtons<T extends Row>({ row, on, approveText = 'Valider', placeholder = 'Expliquez ce qui manque (envoyé à l’intéressé)' }: { row: T; on: ReturnType<typeof useIdentityDecision<T>>; approveText?: string; placeholder?: string }) {
  const { modal } = App.useApp();
  const refuse = () => {
    let reason = '';
    modal.confirm({
      title: 'Motif du refus',
      content: <Input.TextArea rows={3} maxLength={500} onChange={(e) => (reason = e.target.value)} placeholder={placeholder} />,
      okText: 'Refuser',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (reason.trim().length < 3) throw new Error('Motif trop court');
        await on.reject(row, reason.trim());
      },
    });
  };
  return (
    <Space>
      <Button size="small" type="primary" disabled={on.pending} onClick={() => on.approve(row)}>
        {approveText}
      </Button>
      <Button size="small" danger disabled={on.pending} onClick={refuse}>
        Refuser
      </Button>
    </Space>
  );
}
