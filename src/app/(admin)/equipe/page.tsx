'use client';

import { ModalForm, PageContainer, ProFormCheckbox, ProFormSelect, ProFormText, ProFormTextArea, ProTable } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Button, Popconfirm, Space, Tabs, Tag, Typography } from 'antd';
import { useAccountStatus } from '@/components/accounts/account-status';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { fmtDateTime, fullName } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { PLATFORM_RELATIONS, USER_STATUS } from '@/lib/labels';
import type { Role, Staff } from '@/lib/types';

const relationOptions = Object.entries(PLATFORM_RELATIONS).map(([value, label]) => ({ value, label }));

function useRoles() {
  return useQuery({ queryKey: ['roles'], queryFn: () => api<{ items: Role[]; relations: string[] }>('/api/admin/roles') });
}

function InviteForm() {
  const invite = useAction((v: { email: string; firstName: string; lastName: string; phone: string; relations: string[] }) => api('/api/admin/staff', { body: v }), {
    success: 'Invitation envoyée : la personne choisit son mot de passe puis active la double authentification',
    invalidate: [['staff']],
  });
  return (
    <ModalForm<{ email: string; firstName: string; lastName: string; phone: string; relations: string[] }>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title="Inviter un membre de l’équipe"
      trigger={<Button type="primary">Inviter</Button>}
      modalProps={{ destroyOnHidden: true }}
      initialValues={{ relations: ['staff'] }}
      onFinish={async (v) => {
        await invite.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="firstName" label="Prénom" rules={[{ required: true, max: 80 }]} />
      <ProFormText name="lastName" label="Nom" rules={[{ required: true, max: 80 }]} />
      <ProFormText name="email" label="Email" rules={[{ required: true, type: 'email' }]} />
      <ProFormText name="phone" label="Téléphone" rules={[{ required: true }]} placeholder="06 12 34 56 78" />
      <ProFormCheckbox.Group name="relations" label="Droits" layout="vertical" options={relationOptions} rules={[{ required: true, message: 'Au moins un droit.' }]} />
    </ModalForm>
  );
}

function AccessForm({ member, roles }: { member: Staff; roles: Role[] }) {
  const save = useAction((v: { relations: string[]; roleIds: string[] }) => api(`/api/admin/staff/${member.id}/access`, { method: 'PUT', body: v }), { success: 'Droits mis à jour', invalidate: [['staff']] });
  return (
    <ModalForm<{ relations: string[]; roleIds: string[] }>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={`Droits de ${fullName(member)}`}
      trigger={<a>Droits</a>}
      modalProps={{ destroyOnHidden: true }}
      initialValues={{ relations: member.relations, roleIds: member.roles.map((r) => r.id) }}
      onFinish={async (v) => {
        await save.mutateAsync({ relations: v.relations ?? [], roleIds: v.roleIds ?? [] });
        return true;
      }}
    >
      <ProFormCheckbox.Group name="relations" label="Droits directs" layout="vertical" options={relationOptions} />
      <ProFormSelect name="roleIds" label="Rôles personnalisés" mode="multiple" options={roles.map((r) => ({ value: r.id, label: r.name }))} />
    </ModalForm>
  );
}

function RoleForm({ initial, trigger }: { initial?: Role; trigger: React.ReactElement }) {
  const save = useAction((v: { key: string; name: string; description?: string; relations: string[] }) => (initial ? api(`/api/admin/roles/${initial.id}`, { method: 'PUT', body: v }) : api('/api/admin/roles', { body: v })), {
    success: 'Rôle enregistré',
    invalidate: [['roles'], ['staff']],
  });
  return (
    <ModalForm<{ key: string; name: string; description?: string; relations: string[] }>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.name} »` : 'Nouveau rôle'}
      trigger={trigger}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, description: initial.description ?? undefined } : { relations: ['staff'] }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, description: v.description || undefined });
        return true;
      }}
    >
      <ProFormText name="name" label="Nom du rôle" rules={[{ required: true, min: 2, max: 80 }]} placeholder="ex. Commercial Immobilier Casablanca" />
      <ProFormText name="key" label="Identifiant" rules={[{ required: true, pattern: /^[a-z0-9_-]{2,40}$/, message: 'Minuscules, chiffres, - et _.' }]} />
      <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 300 }} />
      <ProFormCheckbox.Group name="relations" label="Droits accordés" layout="vertical" options={relationOptions} rules={[{ required: true, message: 'Au moins un droit.' }]} />
    </ModalForm>
  );
}

/** Équipe Wisal (super admins) : invitations, droits, rôles personnalisés, départ d'un membre (désactivation), réinitialisation de la double authentification. */
export default function Team() {
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api<{ items: Staff[] }>('/api/admin/staff') });
  const roles = useRoles();
  const accountStatus = useAccountStatus({ invalidate: [['staff'], ['crm-assignees']] });
  const reset = useAction((id: string) => api(`/api/admin/staff/${id}/mfa-reset`, { method: 'POST' }), { success: 'Double authentification réinitialisée : à reconfigurer à la prochaine connexion', invalidate: [['staff']] });
  return (
    <PageContainer title="Équipe et rôles">
      <QueryState isPending={staff.isPending} error={staff.error}>
        <Tabs
          items={[
            {
              key: 'staff',
              label: 'Membres',
              children: (
                <ProTable<Staff>
                  rowKey="id"
                  search={false}
                  options={false}
                  dataSource={staff.data?.items ?? []}
                  pagination={false}
                  toolBarRender={() => [<InviteForm key="i" />]}
                  columns={[
                    { title: 'Nom', dataIndex: 'lastName', render: (_, s) => fullName(s) },
                    { title: 'Email', dataIndex: 'email' },
                    { title: 'Droits', dataIndex: 'relations', render: (_, s) => <Space wrap size={4}>{s.relations.map((r) => <Tag key={r} color={r === 'super_admin' ? 'red' : 'blue'}>{PLATFORM_RELATIONS[r]?.split(' (')[0] ?? r}</Tag>)}{s.roles.map((r) => <Tag key={r.id}>{r.name}</Tag>)}</Space> },
                    { title: 'Double auth.', dataIndex: 'mfaEnabled', render: (_, s) => (s.mfaEnabled ? <Tag color="success">Activée</Tag> : <Tag color="warning">À activer</Tag>) },
                    { title: 'Statut', dataIndex: 'status', render: (_, s) => <Tag color={USER_STATUS[s.status]?.color}>{USER_STATUS[s.status]?.label ?? s.status}</Tag> },
                    { title: 'Dernière connexion', dataIndex: 'lastLoginAt', render: (_, s) => fmtDateTime(s.lastLoginAt) },
                    {
                      title: '',
                      valueType: 'option',
                      render: (_, s) => [
                        <AccessForm key="a" member={s} roles={roles.data?.items ?? []} />,
                        s.mfaEnabled && (
                          <Popconfirm key="m" title="Réinitialiser la double authentification ?" description="À faire si la personne a perdu son téléphone et ses codes de secours." okText="Réinitialiser" cancelText="Annuler" onConfirm={() => reset.mutateAsync(s.id)}>
                            <a>Réinitialiser 2FA</a>
                          </Popconfirm>
                        ),
                        accountStatus(s, true),
                      ],
                    },
                  ]}
                />
              ),
            },
            {
              key: 'roles',
              label: 'Rôles personnalisés',
              children: (
                <ProTable<Role>
                  rowKey="id"
                  search={false}
                  options={false}
                  loading={roles.isPending}
                  dataSource={roles.data?.items ?? []}
                  pagination={false}
                  headerTitle={<Typography.Text type="secondary">Un rôle regroupe des droits ; chaque membre peut cumuler plusieurs rôles.</Typography.Text>}
                  toolBarRender={() => [<RoleForm key="n" trigger={<Button type="primary">Nouveau rôle</Button>} />]}
                  columns={[
                    { title: 'Rôle', dataIndex: 'name' },
                    { title: 'Droits', dataIndex: 'relations', render: (_, r) => r.relations.map((x) => <Tag key={x}>{PLATFORM_RELATIONS[x]?.split(' (')[0] ?? x}</Tag>) },
                    { title: 'Membres', dataIndex: 'members', width: 100 },
                    { title: 'Description', dataIndex: 'description', ellipsis: true },
                    { title: '', valueType: 'option', render: (_, r) => [<RoleForm key="e" initial={r} trigger={<a>Modifier</a>} />] },
                  ]}
                />
              ),
            },
          ]}
        />
      </QueryState>
    </PageContainer>
  );
}
