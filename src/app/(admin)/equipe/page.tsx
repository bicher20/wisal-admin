'use client';

import { ProFormCheckbox, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Popconfirm, Space, Tabs, Tag, Typography } from 'antd';
import { useAccountStatus } from '@/components/accounts/account-status';
import { QueryState } from '@/components/query-state';
import { NOT_YET } from '@/components/crm/consents';
import { api, ApiError } from '@/lib/api';
import { NOTHING, stillThere, useWholeEdit } from '@/lib/changes';
import { fmtDateTime, fullName } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { PLATFORM_RELATIONS, USER_STATUS } from '@/lib/labels';
import type { Role, Staff } from '@/lib/types';
import { ModalForm } from '@/components/keep-draft';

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

/** Droits et rôles triés : l'API les rend sans ordre garanti, et l'ordre ne compte pas. */
const accessFields = (m: Staff) => ({ relations: [...m.relations].sort(), roleIds: m.roles.map((r) => r.id).sort() });
const roleFields = (r: Role) => ({ key: r.key, name: r.name, description: r.description || undefined, relations: [...r.relations].sort() });

function AccessForm({ member, roles }: { member: Staff; roles: Role[] }) {
  const qc = useQueryClient();
  const edit = useWholeEdit(accessFields(member), { relations: 'Droits directs', roleIds: 'Rôles personnalisés' }, () => void qc.invalidateQueries({ queryKey: ['staff'] }));
  const save = useAction(
    async (v: { relations: string[]; roleIds: string[] }) => {
      const diff = await edit.merge({ relations: [...v.relations].sort(), roleIds: [...v.roleIds].sort() }, async () => accessFields(stillThere((await api<{ items: Staff[] }>('/api/admin/staff')).items, member.id)));
      return diff && api(`/api/admin/staff/${member.id}/access`, { method: 'PUT', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Droits mis à jour'), invalidate: [['staff']], onError: edit.onError },
  );
  return (
    <ModalForm<{ relations: string[]; roleIds: string[] }>
      draftId={member.id}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={`Droits de ${fullName(member)}`}
      draftLabel="Droits d’un membre de l’équipe"
      trigger={<a>Droits</a>}
      onOpenChange={edit.onOpenChange}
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
  const qc = useQueryClient();
  const edit = useWholeEdit(initial && roleFields(initial), { key: 'Identifiant', name: 'Nom du rôle', description: 'Description', relations: 'Droits accordés' }, () => void qc.invalidateQueries({ queryKey: ['roles'] }));
  const save = useAction(
    async (v: { key: string; name: string; description?: string; relations: string[] }) => {
      if (!initial) return api('/api/admin/roles', { body: v });
      const after = { key: v.key, name: v.name, description: v.description, relations: [...v.relations].sort() };
      const diff = await edit.merge(after, async () => roleFields(stillThere((await api<{ items: Role[] }>('/api/admin/roles')).items, initial.id)));
      return diff && api(`/api/admin/roles/${initial.id}`, { method: 'PUT', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Rôle enregistré'), invalidate: [['roles'], ['staff']], onError: edit.onError },
  );
  return (
    <ModalForm<{ key: string; name: string; description?: string; relations: string[] }>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.name} »` : 'Nouveau rôle'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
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
  const { message } = App.useApp();
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api<{ items: Staff[] }>('/api/admin/staff') });
  const roles = useRoles();
  const accountStatus = useAccountStatus({ invalidate: [['staff'], ['crm-assignees']] });
  const reset = useAction((id: string) => api(`/api/admin/staff/${id}/mfa-reset`, { method: 'POST' }), { success: 'Double authentification réinitialisée : à reconfigurer à la prochaine connexion', invalidate: [['staff']] });
  const invite = useAction((id: string) => api(`/api/admin/staff/${id}/invite`, { method: 'POST' }), {
    success: 'Invitation renvoyée, avec un code neuf',
    onError: (e) => {
      if (!(e instanceof ApiError) || e.status !== 404) return false;
      void message.warning(`${NOT_YET} Si le membre vient d’être supprimé, rechargez la page.`, 6);
      return true;
    },
  });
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
                        // Jamais connecté : invitation perdue ou code expiré
                        !s.lastLoginAt && s.status === 'active' && (
                          <Popconfirm key="i" title={`Renvoyer l’invitation à ${s.email} ?`} description="Le code précédent ne marchera plus." okText="Renvoyer" cancelText="Annuler" onConfirm={() => saved(invite.mutateAsync(s.id))}>
                            <a>Renvoyer l’invitation</a>
                          </Popconfirm>
                        ),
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
