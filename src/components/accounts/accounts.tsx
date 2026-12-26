'use client';

import { ProForm, ProFormSelect, ProFormSwitch, ProFormText, type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Drawer, Form, Input, Popconfirm, Segmented, Space, Table, Tabs, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { changedFields, NOTHING } from '@/lib/changes';
import { NOT_YET } from '@/components/crm/consents';
import { api, ApiError, explain } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { useCan } from '@/lib/session';
import { ACCOUNT_TYPES, ORG_TYPES, USER_STATUS } from '@/lib/labels';
import { ExportButton, History, OwnerSelect } from '@/components/content/shared';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

type Account = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  accountType: string;
  status: string;
  professionalVerification: string | null;
  lastLoginAt: string | null;
  deletionRequestedAt: string | null;
  createdAt: string;
  organizations: string | null;
  listings: number;
};
type AccountDetail = Account & { organizationItems: { id: string; name: string; type: string; city: string | null; verificationStatus: string; role: string }[]; publishedListings: number };
type Org = { id: string; name: string; type: string; city: string | null; verificationStatus: string; members: number; ownerEmail: string | null; createdAt: string };
type OrgDetail = Org & { memberItems: { userId: string; name: string; email: string; role: string; status: string }[]; /** Invitations ouvertes ; absentes des API antérieures. */ invitations?: { id: string; email: string; role: string; sentAt: string; expiresAt: string; expired: boolean }[] };

const ROLES: Record<string, string> = { owner: 'Propriétaire', admin: 'Administrateur', member: 'Membre' };
const VERIF: Record<string, { label: string; color: string }> = { pending: { label: 'À vérifier', color: 'gold' }, approved: { label: 'Vérifiée', color: 'success' }, rejected: { label: 'Refusée', color: 'error' } };
/** Comptes qui ont une structure à l'inscription (même règle que le site). */
const WITH_ORG = new Set(['practitioner', 'agency', 'supplier', 'lab', 'training_org', 'advertiser']);
const typeOptions = Object.entries(ACCOUNT_TYPES)
  .filter(([k]) => !['design_firm', 'contractor'].includes(k))
  .map(([value, label]) => ({ value, label }));

// ======================================================================= Comptes

export function AccountCreate({ onCreated }: { onCreated: (id: string) => void }) {
  const [type, setType] = useState<string | undefined>();
  const create = useAction((v: Record<string, unknown>) => api<{ id: string }>('/api/admin/accounts/users', { body: v }).then((r) => ({ ...r, invited: !!v.sendInvite })), {
    success: (r) => (r.invited ? 'Compte créé : invitation envoyée au client' : 'Compte créé'),
    onSuccess: (r) => {
      removeDraft('creation-compte');
      onCreated(r.id);
    },
  });
  return (
    <ProForm
      initialValues={{ sendInvite: true }}
      submitter={{ searchConfig: { submitText: 'Créer le compte' }, resetButtonProps: false }}
      onFinish={(v: Record<string, unknown>) => saved(create.mutateAsync(v))}
    >
      <KeepDraft id="creation-compte" label="Nouveau compte" />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="Le client choisit lui-même son mot de passe"
        description="Il reçoit un e-mail avec un code et un lien pour définir son mot de passe (l’équipe ne choisit ni ne voit jamais de mot de passe). Modèle de l’e-mail : Contenus › Emails automatiques › « account_invite »."
      />
      <ProFormSelect name="accountType" label="Type de compte" options={typeOptions} rules={[{ required: true, message: 'Obligatoire.' }]} fieldProps={{ onChange: (v: string) => setType(v) }} />
      <Space.Compact block>
        <ProFormText name="firstName" label="Prénom" rules={[{ required: true, max: 80 }]} />
        <ProFormText name="lastName" label="Nom" rules={[{ required: true, max: 80 }]} />
      </Space.Compact>
      <ProFormText name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Adresse e-mail valide attendue.' }]} />
      <ProFormText name="phone" label="Téléphone" rules={[{ required: true, message: 'Obligatoire.' }]} placeholder="06 12 34 56 78" />
      {type && WITH_ORG.has(type) && (
        <>
          <ProFormText name="organizationName" label="Nom de la structure" rules={[{ required: true, min: 2, max: 160 }]} tooltip="Cabinet, agence, laboratoire… le client en devient propriétaire." />
          <ProFormText name="city" label="Ville" rules={[{ min: 2, max: 80 }]} />
        </>
      )}
      <ProFormSwitch name="sendInvite" label="Envoyer l’invitation maintenant" />
    </ProForm>
  );
}

const accountInitial = (u: AccountDetail) => ({ firstName: u.firstName, lastName: u.lastName, email: u.email, phone: u.phone, accountType: u.accountType });

export function AccountEditor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const { modal } = App.useApp();
  const can = useCan();
  const res = useQuery({ queryKey: ['account', id], queryFn: () => api<AccountDetail>(`/api/admin/accounts/users/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['account', id] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'user', id] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<AccountDetail>(`/api/admin/accounts/users/${id}`);
      const before = accountInitial(now);
      const after = onto(before, () => qc.setQueryData(['account', id], now));
      const body = after ? changedFields(before, after) : {};
      return Object.keys(body).length ? api(`/api/admin/accounts/users/${id}`, { method: 'PATCH', body }) : null;
    },
    { success: (r) => (r === null ? NOTHING : 'Compte enregistré'), onSuccess: refresh },
  );
  const status = useAction((v: { status: 'active' | 'disabled'; reason?: string }) => api(`/api/admin/accounts/users/${id}/status`, { body: v }), { success: 'Statut mis à jour', onSuccess: refresh });
  const invite = useAction(() => api(`/api/admin/accounts/users/${id}/invite`, { body: {} }), { success: 'Invitation renvoyée', onSuccess: refresh });
  const erase = useAction((v: { confirmEmail: string; reason: string }) => api(`/api/admin/accounts/users/${id}/erase`, { body: v }), { success: 'Données du compte effacées', onSuccess: refresh });
  const [form] = Form.useForm();
  const kept = useKeptForm(form, id, res.data && accountInitial(res.data));
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const u = res.data;
  const erased = !!u.deletionRequestedAt;
  const askDisable = () => {
    let reason = '';
    modal.confirm({
      title: `Désactiver le compte de ${u.firstName} ${u.lastName} ?`,
      content: (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text>Les sessions ouvertes sont fermées ; le client ne peut plus se connecter jusqu’à la réactivation. Ses annonces restent en l’état.</Typography.Text>
          <Input.TextArea rows={2} maxLength={500} placeholder="Motif (journal d’audit)" onChange={(e) => (reason = e.target.value)} />
        </Space>
      ),
      okText: 'Désactiver',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: () => status.mutateAsync({ status: 'disabled', ...(reason.trim().length >= 3 ? { reason: reason.trim() } : {}) }),
    });
  };
  const askErase = () => {
    let confirmEmail = '';
    let reason = '';
    modal.confirm({
      title: 'Effacer les données de ce compte (loi 09-08) ?',
      content: (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text>
            Action <strong>irréversible</strong> : nom, e-mail, téléphone, profil candidat, alertes et favoris sont effacés ; les annonces sont retirées ; les demandes et paiements restent rattachés à un compte anonyme (obligations comptables). Réservé au super admin.
          </Typography.Text>
          <Input placeholder={`Recopiez ${u.email}`} onChange={(e) => (confirmEmail = e.target.value)} data-testid="erase-email" />
          <Input.TextArea rows={2} maxLength={500} placeholder="Motif (ex. demande écrite du client du …)" onChange={(e) => (reason = e.target.value)} />
        </Space>
      ),
      okText: 'Effacer définitivement',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: () => erase.mutateAsync({ confirmEmail: confirmEmail.trim(), reason: reason.trim() }),
    });
  };
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: erased ? (
            <Alert type="warning" showIcon title={`Compte anonymisé le ${fmtDateTime(u.deletionRequestedAt)}`} description="Les données personnelles ont été effacées ; la fiche ne se modifie plus." />
          ) : (
            <>
            {kept.notice({ accountType: ACCOUNT_TYPES })}
            <ProForm
              form={form}
              initialValues={accountInitial(u)}
              submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
              onFinish={() => kept.save(edit.mutateAsync(kept.edit()))}
            >
              <Space.Compact block>
                <ProFormText name="firstName" label="Prénom" rules={[{ required: true, max: 80 }]} />
                <ProFormText name="lastName" label="Nom" rules={[{ required: true, max: 80 }]} />
              </Space.Compact>
              <ProFormText name="email" label="Email (identifiant de connexion)" rules={[{ required: true, type: 'email' }]} tooltip="Changer l’adresse ferme les sessions ouvertes ; le client est prévenu dans son espace." />
              <ProFormText name="phone" label="Téléphone" rules={[{ required: true }]} />
              <ProFormSelect name="accountType" allowClear={false} label="Type de compte" options={typeOptions} />
            </ProForm>
            </>
          ),
        },
        {
          key: 'structures',
          label: `Structures (${u.organizationItems.length})`,
          children: (
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={u.organizationItems}
              columns={[
                { title: 'Structure', dataIndex: 'name' },
                { title: 'Type', dataIndex: 'type', render: (t: string) => ORG_TYPES[t] ?? t },
                { title: 'Rôle', dataIndex: 'role', render: (r: string) => ROLES[r] ?? r },
                { title: 'Vérification', dataIndex: 'verificationStatus', render: (s: string) => <Tag color={VERIF[s]?.color}>{VERIF[s]?.label ?? s}</Tag> },
              ]}
            />
          ),
        },
        {
          key: 'acces',
          label: 'Accès',
          children: (
            <Space orientation="vertical" style={{ width: '100%' }} size="middle">
              <Descriptions
                size="small"
                column={1}
                bordered
                items={[
                  { key: 's', label: 'Statut', children: <Tag color={USER_STATUS[u.status]?.color}>{erased ? 'Anonymisé' : (USER_STATUS[u.status]?.label ?? u.status)}</Tag> },
                  { key: 'l', label: 'Dernière connexion', children: fmtDateTime(u.lastLoginAt) },
                  { key: 'c', label: 'Créé le', children: fmtDateTime(u.createdAt) },
                  { key: 'a', label: 'Annonces (en ligne)', children: `${u.listings} (${u.publishedListings})` },
                ]}
              />
              {!erased && (
                <Space wrap>
                  {u.status === 'disabled' ? (
                    <Button type="primary" loading={status.isPending} onClick={() => status.mutate({ status: 'active' })} data-testid="account-enable">
                      Réactiver
                    </Button>
                  ) : (
                    <Button loading={status.isPending} onClick={askDisable} data-testid="account-disable">
                      Désactiver
                    </Button>
                  )}
                  {u.status === 'active' && (
                    <Button loading={invite.isPending} onClick={() => invite.mutate()} data-testid="account-invite">
                      Renvoyer l’invitation (mot de passe)
                    </Button>
                  )}
                  {can('can_erase_accounts') && (
                    <Button danger loading={erase.isPending} onClick={askErase} data-testid="account-erase">
                      Effacer les données (loi 09-08)
                    </Button>
                  )}
                </Space>
              )}
            </Space>
          ),
        },
        { key: 'historique', label: 'Historique', children: <History targetType="user" targetId={id} path={`/api/admin/accounts/users/${id}/history`} /> },
      ]}
    />
  );
}

export function AccountsTable() {
  const ref = useRef<ActionType>(null);
  const [q, setQ] = useState('');
  const [accountType, setAccountType] = useState<string | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [erased, setErased] = useState<'exclude' | 'only'>('exclude');
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const filters = { q: q || undefined, accountType, status, erased };
  return (
    <>
      <ProTable<Account>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle="Comptes clients"
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
        tableAlertRender={false}
        toolBarRender={() => [
          <Segmented key="v" value={erased} onChange={(v) => setErased(v as typeof erased)} options={[{ value: 'exclude', label: 'Comptes' }, { value: 'only', label: 'Anonymisés' }]} />,
          <ExportButton key="csv" path="/api/admin/accounts/users/export.csv" filters={filters} selected={selected} name="comptes" />,
          <Button key="new" type="primary" onClick={() => setOpen('new')} data-testid="new-account">
            Nouveau compte
          </Button>,
        ]}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Nom, email, téléphone" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} data-testid="account-search" />
              <Select allowClear placeholder="Type de compte" style={{ width: 200 }} value={accountType} onChange={setAccountType} options={typeOptions} />
              <Select allowClear placeholder="Statut" style={{ width: 160 }} value={status} onChange={setStatus} options={Object.entries(USER_STATUS).map(([value, v]) => ({ value, label: v.label }))} />
            </Space>
          ),
        }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: Account[]; total: number }>('/api/admin/accounts/users', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} compte(s)` }}
        onRow={(u) => ({ onClick: () => setOpen(u.id), style: { cursor: 'pointer' } })}
        scroll={{ x: 900 }}
        columns={[
          { title: 'Nom', dataIndex: 'lastName', render: (_, u) => <a>{`${u.firstName} ${u.lastName}`}</a> },
          { title: 'Email', dataIndex: 'email', ellipsis: true },
          { title: 'Téléphone', dataIndex: 'phone', width: 140 },
          { title: 'Type', dataIndex: 'accountType', width: 170, render: (_, u) => ACCOUNT_TYPES[u.accountType] ?? u.accountType },
          { title: 'Structures', dataIndex: 'organizations', ellipsis: true, render: (_, u) => u.organizations ?? '—' },
          { title: 'Statut', dataIndex: 'status', width: 130, render: (_, u) => <Tag color={USER_STATUS[u.status]?.color}>{u.deletionRequestedAt ? 'Anonymisé' : (USER_STATUS[u.status]?.label ?? u.status)}</Tag> },
          { title: 'Créé le', dataIndex: 'createdAt', width: 140, render: (_, u) => fmtDateTime(u.createdAt) },
        ]}
      />
      <Drawer open={open !== null} onClose={() => setOpen(null)} size={720} title={open === 'new' ? 'Nouveau compte client' : 'Compte client'} destroyOnHidden>
        {open === 'new' && (
          <AccountCreate
            onCreated={(id) => {
              ref.current?.reload();
              setOpen(id);
            }}
          />
        )}
        {open && open !== 'new' && <AccountEditor id={open} onChanged={() => ref.current?.reload()} />}
      </Drawer>
    </>
  );
}

// ======================================================================= Structures

const orgInitial = (o: OrgDetail) => ({ name: o.name, city: o.city ?? undefined, type: o.type });

export function OrgEditor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const { message, modal } = App.useApp();
  const res = useQuery({ queryKey: ['account-org', id], queryFn: () => api<OrgDetail>(`/api/admin/accounts/organizations/${id}`) });
  const [member, setMember] = useState<string | undefined>();
  const [role, setRole] = useState<'owner' | 'admin' | 'member'>('member');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['account-org', id] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'organization', id] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<OrgDetail>(`/api/admin/accounts/organizations/${id}`);
      const before = orgInitial(now);
      const after = onto(before, () => qc.setQueryData(['account-org', id], now));
      const fields = (o: typeof before) => ({ name: o.name, city: o.city?.trim() || null, type: o.type });
      const body = after ? changedFields(fields(before), fields(after)) : {};
      return Object.keys(body).length ? api(`/api/admin/accounts/organizations/${id}`, { method: 'PATCH', body }) : null;
    },
    { success: (r) => (r === null ? NOTHING : 'Structure enregistrée'), onSuccess: refresh },
  );
  const setRoleOf = useAction((v: { userId: string; role: string }) => api<{ invited?: boolean } | null>(`/api/admin/accounts/organizations/${id}/members`, { method: 'PUT', body: v }), { success: (r) => (r?.invited ? 'Invitation enregistrée : la personne devient membre quand elle l’accepte' : 'Membres mis à jour'), onSuccess: refresh });
  const remove = useAction((userId: string) => api(`/api/admin/accounts/organizations/${id}/members/${userId}`, { method: 'DELETE' }), { success: 'Membre retiré', onSuccess: refresh });
  /** Invitation finie entre-temps, ou API sans ces routes : la même réponse 404, donc les deux sont dites. */
  const invitationGone = (e: unknown) => {
    if (!(e instanceof ApiError) || e.status !== 404) return false;
    void message.warning(`Rien n’a été fait : cette invitation n’est plus en attente (acceptée, annulée ou remplacée), ou la fonction n’est pas encore disponible sur ce serveur. La liste est relue.`, 8);
    refresh();
    return true;
  };
  // Ni « e-mail parti », ni « compte existant » : l'API ne le dit pas, l'écran non plus
  const renew = useAction((i: string) => api(`/api/admin/accounts/organizations/${id}/invitations/${i}/resend`, { method: 'POST' }), { success: 'Invitation renouvelée. Si la personne ne reçoit rien d’ici demain, renvoyez-la.', onSuccess: refresh, onError: invitationGone });
  const cancel = useAction((i: string) => api(`/api/admin/accounts/organizations/${id}/invitations/${i}`, { method: 'DELETE' }), { success: 'Invitation annulée : son lien ne marche plus', onSuccess: refresh, onError: invitationGone });
  const [form] = Form.useForm();
  const kept = useKeptForm(form, id, res.data && orgInitial(res.data));
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const o = res.data;
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: (
            <>
            {kept.notice({ type: ORG_TYPES })}
            <ProForm
              form={form}
              initialValues={orgInitial(o)}
              submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
              onFinish={() => kept.save(edit.mutateAsync(kept.edit()))}
            >
              <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 160 }]} />
              <ProFormText name="city" label="Ville" rules={[{ min: 2, max: 80 }]} />
              <ProFormSelect name="type" allowClear={false} label="Type" options={Object.entries(ORG_TYPES).map(([value, label]) => ({ value, label }))} tooltip="À changer seulement pour corriger une erreur de saisie : le type décide des rubriques accessibles." />
              <Typography.Paragraph type="secondary">
                Vérification : <Tag color={VERIF[o.verificationStatus]?.color}>{VERIF[o.verificationStatus]?.label ?? o.verificationStatus}</Tag> (écran Vérifications).
              </Typography.Paragraph>
            </ProForm>
            </>
          ),
        },
        {
          key: 'membres',
          label: `Membres (${o.memberItems.length})`,
          children: (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Table
                size="small"
                rowKey="userId"
                pagination={false}
                dataSource={o.memberItems}
                columns={[
                  { title: 'Nom', dataIndex: 'name' },
                  { title: 'Email', dataIndex: 'email', ellipsis: true },
                  {
                    title: 'Rôle',
                    dataIndex: 'role',
                    width: 170,
                    render: (r: string, m) => (
                      <Select size="small" aria-label={`Rôle de ${m.name}`} value={r} style={{ width: 150 }} onChange={(next) => (next === 'owner' ? modal.confirm({ title: `Transférer la propriété à ${m.name} ?`, content: 'Le propriétaire actuel devient administrateur.', okText: 'Transférer', cancelText: 'Annuler', onOk: () => setRoleOf.mutateAsync({ userId: m.userId, role: next }) }) : setRoleOf.mutate({ userId: m.userId, role: next }))} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
                    ),
                  },
                  {
                    title: '',
                    width: 90,
                    render: (_: unknown, m) =>
                      m.role !== 'owner' && (
                        <a style={{ color: 'var(--ant-color-error)' }} onClick={() => modal.confirm({ title: `Retirer ${m.name} de la structure ?`, okText: 'Retirer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => remove.mutateAsync(m.userId) })}>
                          Retirer
                        </a>
                      ),
                  },
                ]}
              />
              <Typography.Text strong>Invitations</Typography.Text>
              {o.invitations ? (
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  dataSource={o.invitations}
                  locale={{ emptyText: 'Aucune invitation en attente' }}
                  columns={[
                    { title: 'Email', dataIndex: 'email', ellipsis: true },
                    { title: 'Rôle', dataIndex: 'role', width: 130, render: (r: string) => ROLES[r] ?? r },
                    { title: 'Envoyée le', dataIndex: 'sentAt', width: 150, render: (d: string) => fmtDateTime(d) },
                    { title: 'État', width: 200, render: (_: unknown, i) => (i.expired ? <Tag color="error">Expirée le {fmtDateTime(i.expiresAt)}</Tag> : <Tag color="processing">En attente</Tag>) },
                    {
                      title: '',
                      width: 220,
                      render: (_: unknown, i) => (
                        <Space>
                          <Popconfirm title={`Renvoyer l’invitation à ${i.email} ?`} description="Sa durée de validité repart de zéro." okText="Renvoyer" cancelText="Fermer" onConfirm={() => saved(renew.mutateAsync(i.id))}>
                            <a>Renvoyer</a>
                          </Popconfirm>
                          <Popconfirm title={`Annuler l’invitation de ${i.email} ?`} description="Son lien ne marchera plus. Vous pourrez l’inviter de nouveau." okText="Annuler l’invitation" cancelText="Fermer" okButtonProps={{ danger: true }} onConfirm={() => saved(cancel.mutateAsync(i.id))}>
                            <a style={{ color: 'var(--ant-color-error)' }}>Annuler l’invitation</a>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
              ) : (
                <Typography.Text type="secondary">Invitations d’une structure. {NOT_YET}</Typography.Text>
              )}
              <Typography.Text strong>Ajouter un membre (compte existant)</Typography.Text>
              {o.invitations && <Typography.Text type="secondary">Elle reçoit une invitation, et devient membre quand elle l’accepte.</Typography.Text>}
              <Space.Compact block>
                <div style={{ flex: 1 }}>
                  <OwnerSelect value={member} onChange={setMember} />
                </div>
                <Select aria-label="Rôle" value={role} style={{ width: 160 }} onChange={setRole} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
                <Button disabled={!member} loading={setRoleOf.isPending} onClick={() => member && setRoleOf.mutate({ userId: member, role })}>
                  Ajouter
                </Button>
              </Space.Compact>
            </Space>
          ),
        },
        { key: 'historique', label: 'Historique', children: <History targetType="organization" targetId={id} /> },
      ]}
    />
  );
}

export function OrganizationsTable() {
  const ref = useRef<ActionType>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState<string | undefined>();
  const [verificationStatus, setVerif] = useState<string | undefined>();
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const filters = { q: q || undefined, type, verificationStatus };
  const create = useAction((v: Record<string, unknown>) => api<{ id: string }>('/api/admin/accounts/organizations', { body: v }), {
    success: 'Structure créée',
    onSuccess: (r) => {
      removeDraft('creation-structure');
      ref.current?.reload();
      setOpen(r.id);
    },
  });
  return (
    <>
      <ProTable<Org>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle="Structures (cabinets, agences, laboratoires…)"
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
        tableAlertRender={false}
        toolBarRender={() => [
          <ExportButton key="csv" path="/api/admin/accounts/organizations/export.csv" filters={filters} selected={selected} name="structures" testId="export-orgs" />,
          <Button key="new" type="primary" onClick={() => setOpen('new')}>
            Nouvelle structure
          </Button>,
        ]}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Nom, ville" style={{ width: 220 }} onSearch={(v) => setQ(v.trim())} data-testid="org-search" />
              <Select allowClear placeholder="Type" style={{ width: 200 }} value={type} onChange={setType} options={Object.entries(ORG_TYPES).map(([value, label]) => ({ value, label }))} />
              <Select allowClear placeholder="Vérification" style={{ width: 160 }} value={verificationStatus} onChange={setVerif} options={Object.entries(VERIF).map(([value, v]) => ({ value, label: v.label }))} />
            </Space>
          ),
        }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: Org[]; total: number }>('/api/admin/accounts/organizations', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showTotal: (t) => `${t} structure(s)` }}
        onRow={(o) => ({ onClick: () => setOpen(o.id), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Nom', dataIndex: 'name', render: (_, o) => <a>{o.name}</a> },
          { title: 'Type', dataIndex: 'type', width: 190, render: (_, o) => ORG_TYPES[o.type] ?? o.type },
          { title: 'Ville', dataIndex: 'city', width: 130 },
          { title: 'Propriétaire', dataIndex: 'ownerEmail', ellipsis: true },
          { title: 'Membres', dataIndex: 'members', width: 90 },
          { title: 'Vérification', dataIndex: 'verificationStatus', width: 130, render: (_, o) => <Tag color={VERIF[o.verificationStatus]?.color}>{VERIF[o.verificationStatus]?.label ?? o.verificationStatus}</Tag> },
        ]}
      />
      <Drawer open={open !== null} onClose={() => setOpen(null)} size={720} title={open === 'new' ? 'Nouvelle structure' : 'Structure'} destroyOnHidden>
        {open === 'new' && (
          <ProForm
            submitter={{ searchConfig: { submitText: 'Créer' }, resetButtonProps: false }}
            onFinish={(v: Record<string, unknown>) => saved(create.mutateAsync(v))}
          >
            <KeepDraft id="creation-structure" label="Nouvelle structure" />
            <ProForm.Item name="ownerId" label="Propriétaire (compte client)" rules={[{ required: true, message: 'Choisissez le compte.' }]}>
              <OwnerSelect />
            </ProForm.Item>
            <ProFormSelect name="type" label="Type" options={Object.entries(ORG_TYPES).map(([value, label]) => ({ value, label }))} rules={[{ required: true }]} />
            <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 160 }]} />
            <ProFormText name="city" label="Ville" rules={[{ min: 2, max: 80 }]} />
          </ProForm>
        )}
        {open && open !== 'new' && <OrgEditor id={open} onChanged={() => ref.current?.reload()} />}
      </Drawer>
    </>
  );
}
