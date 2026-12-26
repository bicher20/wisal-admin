'use client';

import { ProFormSelect, ProFormSwitch, ProFormText } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Form, Popconfirm, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { NOT_YET, notYet, usePartners } from '@/components/crm/consents';
import { ModalForm } from '@/components/keep-draft';
import { QueryState } from '@/components/query-state';
import { api, ApiError } from '@/lib/api';
import { differences, NOTHING, refuseUnseen, stillThere, useWholeEdit } from '@/lib/changes';
import { saved, useAction } from '@/lib/hooks';
import { LEAD_RUBRICS, RUBRICS } from '@/lib/labels';
import type { Partner } from '@/lib/types';

const LIST = '/api/admin/partners';
const LABELS = { name: 'Nom', organizationId: 'Structure liée', rubrics: 'Rubriques', active: 'Actif' };
const read = async (id: string) => stillThere((await api<{ items: Partner[] }>(LIST)).items, id);
const fields = (p: Pick<Partner, 'name' | 'rubrics' | 'active'> & { organizationId?: string | null }) => ({ name: p.name.trim(), organizationId: p.organizationId ?? null, rubrics: [...p.rubrics].sort(), active: p.active });
const options = Object.entries(LEAD_RUBRICS).map(([value, label]) => ({ value, label }));

type OrgChoice = { id: string; name: string; city: string | null };
/** Structures, avec le droit commercial. API d'avant : liste des contenus, qui demande un autre droit. */
const searchOrganizations = async (q: string): Promise<OrgChoice[]> =>
  (
    await api<{ items: OrgChoice[] }>('/api/admin/partners/organizations', { query: { q } }).catch((e: unknown) => {
      if (!notYet(e)) throw e;
      return api<{ items: OrgChoice[] }>('/api/admin/content/organizations', { query: { q, limit: 50 } });
    })
  ).items;

function PartnerForm({ initial, trigger }: { initial?: Partner; trigger: React.ReactElement }) {
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const reload = () => void qc.invalidateQueries({ queryKey: ['partners'] });
  const edit = useWholeEdit(initial && fields(initial), LABELS, reload);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const locked = !!initial?.accepted;
  const orgs = useQuery({ queryKey: ['partner-orgs', q], enabled: open && !locked && q.trim().length >= 2, retry: false, queryFn: () => searchOrganizations(q.trim()) });
  const found = (orgs.data ?? []).map((o) => ({ value: o.id, label: `${o.name}${o.city ? ` · ${o.city}` : ''}` }));
  const linked = initial?.organizationId && !found.some((o) => o.value === initial.organizationId) ? [{ value: initial.organizationId, label: initial.organizationName ?? 'Structure liée' }] : [];
  const save = useAction(
    async (v: Parameters<typeof fields>[0]) => {
      const after = fields(v);
      if (!initial) return api(LIST, { body: after });
      let now = after;
      const diff = await edit.merge(after, async () => (now = fields(await read(initial.id))));
      // Remis sur le site : jamais sous un nom qu'un collègue vient de changer
      if (diff?.changes.active) refuseUnseen(fields(initial), now, LABELS);
      return diff && api(`${LIST}/${initial.id}`, { method: 'PATCH', body: diff.changes });
    },
    {
      success: (r) => (r === null ? NOTHING : 'Partenaire enregistré'),
      invalidate: [['partners']],
      onError: (e) => {
        edit.onError(e);
        // Un client vient de l'accepter : la fiche relue grise le nom et la structure, remis à leur valeur
        if (!initial || !(e instanceof ApiError) || e.code !== 'PARTNER_ACCEPTED') return;
        form.setFieldsValue({ name: initial.name, organizationId: initial.organizationId });
        reload();
      },
    },
  );
  return (
    <ModalForm<Parameters<typeof fields>[0]>
      form={form}
      title={initial ? `Modifier « ${initial.name} »` : 'Nouveau partenaire'}
      draftId={initial?.id}
      trigger={trigger}
      onOpenChange={(o) => {
        setOpen(o);
        edit.onOpenChange(o);
      }}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...fields(initial), organizationId: initial.organizationId ?? undefined } : { rubrics: [], active: true }}
      onFinish={(v) => saved(save.mutateAsync(v))}
    >
      {locked && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Un client a déjà accepté ce partenaire" description="Son accord vaut pour ce nom et cette structure : ils ne se modifient plus. Pour un autre nom ou une autre structure, créez un autre partenaire et désactivez celui-ci." />}
      <ProFormText name="name" label="Nom lu par le client" disabled={locked} rules={[{ required: true, min: 2, max: 160 }]} />
      <ProFormSelect
        name="organizationId"
        label="Structure du site (facultatif)"
        disabled={locked}
        allowClear
        showSearch
        placeholder={orgs.error ? 'Votre rôle ne permet pas de chercher une structure' : 'Deux lettres du nom au moins. Vide : partenaire sans espace sur le site'}
        extra="Si vous liez une structure, le client lit aussi son nom : c’est elle qui recevra ses coordonnées."
        fieldProps={{ filterOption: false, onSearch: setQ, notFoundContent: q.trim().length < 2 ? 'Tapez deux lettres au moins' : orgs.isFetching ? 'Recherche…' : 'Aucune structure de ce nom' }}
        options={[...linked, ...found]}
      />
      <ProFormSelect name="rubrics" label="Rubriques où le proposer" mode="multiple" options={options} rules={initial ? [] : [{ required: true, message: 'Choisissez au moins une rubrique.' }]} extra="Sans rubrique, il n’est proposé dans aucun formulaire." />
      <ProFormSwitch name="active" label="Actif" extra="Désactivé : il n’est plus proposé. Les accords déjà donnés restent valables." />
    </ModalForm>
  );
}

/** Partenaires proposés aux clients dans les formulaires. Jamais supprimés : les accords donnés les citent. */
export default function Partners() {
  const q = usePartners();
  const qc = useQueryClient();
  const setActive = useAction(
    async (v: { p: Partner; active: boolean }) => {
      if (v.active) {
        // Remis sur le site tel qu'affiché, pas tel qu'un collègue vient de le changer
        const names = differences(fields(v.p), fields(await read(v.p.id)), LABELS);
        if (names.length) {
          void qc.invalidateQueries({ queryKey: ['partners'] });
          throw new ApiError(409, 'CHANGED_SINCE', `Rien n’a été publié : ${names.map((n) => `« ${n} »`).join(', ')} ${names.length > 1 ? 'ont' : 'a'} changé depuis l’affichage. La liste est actualisée : relisez, puis recommencez.`);
        }
      }
      return api(`${LIST}/${v.p.id}`, { method: 'PATCH', body: { active: v.active } });
    },
    { success: 'Partenaire mis à jour', invalidate: [['partners']] },
  );
  if (notYet(q.error))
    return (
      <PageContainer title="Partenaires">
        <Alert type="info" showIcon title="Partenaires" description={NOT_YET} />
      </PageContainer>
    );
  const items = q.data ?? [];
  const empty = Object.keys(RUBRICS).filter((r) => !items.some((p) => p.active && p.rubrics.includes(r)));
  return (
    <PageContainer title="Partenaires" content="Ceux à qui l’équipe transmet des demandes. Le client accepte chacun par son nom, dans le formulaire ou plus tard.">
      <QueryState isPending={q.isPending} error={q.error}>
        {empty.length > 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            data-testid="rubriques-sans-partenaire"
            title="Rubriques sans partenaire actif"
            description={`${empty.map((r) => RUBRICS[r]).join(', ')} : le site n’y montre aucune case d’accord. L’équipe devra demander l’accord après coup pour transmettre.`}
          />
        )}
        <ProTable<Partner>
          rowKey="id"
          search={false}
          options={false}
          dataSource={items}
          pagination={{ pageSize: 50, hideOnSinglePage: true }}
          toolBarRender={() => [<PartnerForm key="n" trigger={<Button type="primary">Nouveau partenaire</Button>} />]}
          columns={[
            {
              title: 'Partenaire',
              dataIndex: 'name',
              render: (_, p) => (
                <Space orientation="vertical" size={0}>
                  <Typography.Text strong>{p.name}</Typography.Text>
                  {p.organizationId && <Typography.Text type="secondary">structure {p.organizationName ?? 'inconnue'}</Typography.Text>}
                  {p.shownName && p.shownName !== p.name && <Typography.Text type="secondary">Le client lit : {p.shownName}</Typography.Text>}
                </Space>
              ),
            },
            { title: 'Rubriques', dataIndex: 'rubrics', render: (_, p) => (p.rubrics.length ? p.rubrics.map((r) => LEAD_RUBRICS[r] ?? r).join(', ') : <Typography.Text type="secondary">Aucun formulaire</Typography.Text>) },
            { title: 'Accords en cours', dataIndex: 'activeConsents', width: 140 },
            { title: 'État', dataIndex: 'active', width: 110, render: (_, p) => (p.active ? <Tag color="success">Actif</Tag> : <Tag>Désactivé</Tag>) },
            {
              title: '',
              valueType: 'option',
              width: 200,
              render: (_, p) => [
                <PartnerForm key="e" initial={p} trigger={<a>Modifier</a>} />,
                p.active ? (
                  <Popconfirm key="d" title="Désactiver ce partenaire ?" description="Il n’est plus proposé aux clients. Les accords déjà donnés restent valables." okText="Désactiver" cancelText="Annuler" onConfirm={() => saved(setActive.mutateAsync({ p, active: false }))}>
                    <a>Désactiver</a>
                  </Popconfirm>
                ) : (
                  <a key="a" onClick={() => setActive.mutate({ p, active: true })}>
                    Réactiver
                  </a>
                ),
              ],
            },
          ]}
        />
      </QueryState>
    </PageContainer>
  );
}
