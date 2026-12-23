'use client';

import { App, Input, Space, Typography } from 'antd';
import type { QueryKey } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fullName } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useMe } from '@/lib/session';

type Person = { id: string; firstName: string; lastName: string; status: string };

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
          {staff && (
            <Typography.Text>
              Ses demandes ouvertes restent à son nom :{' '}
              <a href={`/crm/liste?assignee=${u.id}`} target="_blank" rel="noreferrer">
                les voir et les réattribuer
              </a>
              .
            </Typography.Text>
          )}
          <Input.TextArea rows={2} maxLength={500} placeholder="Motif (journal d’audit)" onChange={(e) => (reason = e.target.value)} />
        </Space>
      ),
      okText: 'Désactiver',
      okButtonProps: { danger: true },
      cancelText: 'Annuler',
      onOk: () => set.mutateAsync({ id: u.id, status: 'disabled', reason: reason.trim() || undefined }),
    });
  };
  /** Lien d'action d'une ligne, ou rien : soi-même, ou adresse jamais confirmée (l'API n'a rien à désactiver). */
  return function accountStatus(u: Person, staff: boolean) {
    if (u.status === 'disabled')
      return (
        <a key="on" onClick={() => set.mutate({ id: u.id, status: 'active' })}>
          Réactiver
        </a>
      );
    if (!me || u.id === me.id || u.status === 'pending_email') return null;
    return (
      <a key="off" style={{ color: 'var(--ant-color-error)' }} onClick={() => disable(u, staff)}>
        Désactiver
      </a>
    );
  };
}
