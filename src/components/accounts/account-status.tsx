'use client';

import { App, Button, Input, Space, Typography } from 'antd';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useStages } from '@/components/crm/use-crm';
import { api } from '@/lib/api';
import { fullName } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useMe } from '@/lib/session';

type Person = { id: string; firstName: string; lastName: string; status: string };

/** Demandes encore ouvertes d'une personne, étape par étape (l'API filtre par étape, pas « ouvertes ») : liens vers la liste exacte. */
function OpenLeads({ userId }: { userId: string }) {
  const stages = useStages();
  const open = (stages.data ?? []).filter((s) => s.kind === 'open');
  const q = useQuery({
    queryKey: ['leads', 'open-of', userId, open.map((s) => s.key)],
    enabled: open.length > 0,
    queryFn: () => Promise.all(open.map(async (s) => ({ ...s, total: (await api<{ total?: number; items: unknown[] }>('/api/admin/crm/leads', { query: { assignee: userId, stage: s.key, limit: 1 } })).total ?? 0 }))),
  });
  if (stages.error || q.error) return <Typography.Text type="warning">Ses demandes ouvertes n’ont pas pu être comptées : vérifiez-les dans le CRM.</Typography.Text>;
  if (!q.data) return <Typography.Text type="secondary">Recherche de ses demandes ouvertes…</Typography.Text>;
  const rows = q.data.filter((s) => s.total > 0);
  if (!rows.length) return <Typography.Text>Aucune demande ouverte à son nom.</Typography.Text>;
  return (
    <Typography.Text>
      Demandes ouvertes à son nom, à réattribuer :{' '}
      {rows.map((s, i) => (
        <span key={s.key}>
          {i > 0 && ', '}
          <a href={`/crm/liste?assignee=${userId}&stage=${s.key}`} target="_blank" rel="noreferrer">
            {s.label} ({s.total})
          </a>
        </span>
      ))}
    </Typography.Text>
  );
}

/**
 * « Désactiver » / « Réactiver » un compte, équipe comprise (A10-5, droit super admin) : sessions fermées, motif tracé.
 * Rien pour soi-même : l'API le refuse. Au départ d'un membre, ses demandes ouvertes restent à son nom : lien pour les
 * retrouver et les réattribuer (ouvert dans un nouvel onglet, la confirmation reste affichée).
 */
export function useAccountStatus(opts: { onDone?: () => void; invalidate?: QueryKey[] }) {
  const { modal } = App.useApp();
  const { data: me } = useMe();
  const set = useAction((v: { id: string; status: 'active' | 'disabled'; reason?: string }) => api(`/api/admin/users/${v.id}/status`, { body: { status: v.status, reason: v.reason } }).then(() => v.status), {
    success: (s) => (s === 'active' ? 'Compte réactivé' : 'Compte désactivé : ses sessions sont fermées'),
    invalidate: opts.invalidate,
    onSuccess: opts.onDone,
  });
  const disable = (u: Person, staff: boolean) => {
    let reason = '';
    modal.confirm({
      title: `Désactiver le compte de ${fullName(u)} ?`,
      content: (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text>Ses sessions sont fermées aussitôt et la connexion devient impossible, jusqu’à une réactivation.</Typography.Text>
          {staff && <OpenLeads userId={u.id} />}
          <Input.TextArea rows={2} maxLength={500} placeholder="Motif (journal d’audit)" onChange={(e) => (reason = e.target.value)} />
        </Space>
      ),
      okText: 'Désactiver',
      okButtonProps: { danger: true },
      cancelText: 'Annuler',
      onOk: () => set.mutateAsync({ id: u.id, status: 'disabled', reason: reason.trim() || undefined }),
    });
  };
  /** Bouton d'une ligne (accessible au clavier), ou rien : soi-même, ou adresse jamais confirmée (l'API n'a rien à désactiver). */
  return function accountStatus(u: Person, staff: boolean) {
    if (u.status === 'disabled')
      return (
        <Button key="on" type="link" size="small" onClick={() => set.mutate({ id: u.id, status: 'active' })}>
          Réactiver
        </Button>
      );
    if (!me || u.id === me.id || u.status === 'pending_email') return null;
    return (
      <Button key="off" type="link" size="small" danger onClick={() => disable(u, staff)}>
        Désactiver
      </Button>
    );
  };
}
