'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { App, Input, Tabs, Tag } from 'antd';
import Link from 'next/link';
import { useRef } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime, fullName } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ACCOUNT_TYPES, USER_STATUS } from '@/lib/labels';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { pageQuery, pageResult } from '@/lib/table';
import type { AdminUser } from '@/lib/users';
import { ExampleTag } from '@/components/example-tag';
import { AccountsTable, OrganizationsTable } from '@/components/accounts/accounts';

/**
 * Comptes et structures : l'équipe (modération) crée un compte au nom d'un client (invitation), corrige les coordonnées,
 * désactive / réactive, gère les structures et leurs membres ; effacement des données (loi 09-08) par le super admin.
 * L'onglet « Tous les comptes » (équipe comprise, crédits) reste réservé au super admin.
 */
export default function UsersPage() {
  const can = useCan();
  return (
    <PageContainer title="Utilisateurs et structures">
      <Tabs
        destroyOnHidden
        items={allowedTabs([
          { key: 'comptes', droits: ['can_manage_accounts'], label: 'Comptes clients', children: <AccountsTable /> },
          { key: 'structures', droits: ['can_manage_accounts'], label: 'Structures', children: <OrganizationsTable /> },
          { key: 'tous', droits: ['can_manage_users'], label: 'Tous les comptes (super admin)', children: <AllUsers /> },
        ], can)}
      />
    </PageContainer>
  );
}

/** Tous les comptes du site, équipe comprise : recherche, crédits, désactivation motivée (réservé aux super admins). */
function AllUsers() {
  const ref = useRef<ActionType>(null);
  const { modal } = App.useApp();
  const setStatus = useAction((v: { id: string; status: 'active' | 'disabled'; reason?: string }) => api(`/api/admin/users/${v.id}/status`, { body: { status: v.status, reason: v.reason } }), {
    success: 'Statut mis à jour',
    onSuccess: () => ref.current?.reload(),
  });
  const disable = (u: AdminUser) => {
    let reason = '';
    modal.confirm({
      title: `Désactiver le compte de ${fullName(u)} ?`,
      content: <Input.TextArea rows={2} maxLength={500} placeholder="Motif (journal d’audit)" onChange={(e) => (reason = e.target.value)} />,
      okText: 'Désactiver',
      okButtonProps: { danger: true },
      cancelText: 'Annuler',
      onOk: () => setStatus.mutateAsync({ id: u.id, status: 'disabled', reason: reason.trim() || undefined }),
    });
  };
  return (
    <>
      <ProTable<AdminUser>
        actionRef={ref}
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
        request={async (params) => {
          const p = pageQuery(params);
          const items = (await api<{ items: AdminUser[] }>('/api/admin/users', { query: { q: params.q, kind: params.kind, accountType: params.accountType, status: params.status, limit: p.limit, offset: p.offset } })).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 25, showSizeChanger: false }}
        scroll={{ x: 1000 }}
        columns={[
          { title: 'Recherche', dataIndex: 'q', hideInTable: true, fieldProps: { placeholder: 'Nom, email, téléphone' } },
          { title: 'Nom', dataIndex: 'lastName', search: false, render: (_, u) => fullName(u) },
          { title: 'Email', dataIndex: 'email', search: false, copyable: true, render: (dom, u) => <>{dom}<ExampleTag row={u} /></> },
          { title: 'Téléphone', dataIndex: 'phone', search: false },
          { title: 'Profil', dataIndex: 'accountType', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(ACCOUNT_TYPES).map(([k, v]) => [k, { text: v }])), render: (_, u) => ACCOUNT_TYPES[u.accountType] ?? u.accountType },
          { title: 'Type', dataIndex: 'kind', valueType: 'select', valueEnum: { customer: { text: 'Client' }, staff: { text: 'Équipe' } }, render: (_, u) => (u.kind === 'staff' ? <Tag color="blue">Équipe</Tag> : 'Client') },
          { title: 'Statut', dataIndex: 'status', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(USER_STATUS).map(([k, v]) => [k, { text: v.label }])), render: (_, u) => <Tag color={USER_STATUS[u.status]?.color}>{USER_STATUS[u.status]?.label}</Tag> },
          { title: 'Inscrit le', dataIndex: 'createdAt', search: false, render: (_, u) => fmtDateTime(u.createdAt) },
          {
            title: '',
            valueType: 'option',
            render: (_, u) => [
              <Link key="c" href={`/credits?user=${u.id}&nom=${encodeURIComponent(fullName(u))}&email=${encodeURIComponent(u.email)}`}>Crédits</Link>,
              u.status === 'disabled' ? (
                <a key="a" onClick={() => setStatus.mutate({ id: u.id, status: 'active' })}>Réactiver</a>
              ) : (
                u.kind !== 'staff' && <a key="d" onClick={() => disable(u)} style={{ color: '#cf1322' }}>Désactiver</a>
              ),
            ],
          },
        ]}
      />
    </>
  );
}
