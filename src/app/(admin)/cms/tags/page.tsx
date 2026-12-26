'use client';

import { ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Alert, App, Form, Button, Descriptions, Input, Modal, Segmented, Space, Tabs, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { CRM_COLORS, FACET_COLORS, FACET_LABELS, TARGET_LABELS, useAdminTags, useCrmLabels, type AdminTag, type CrmColor, type CrmLabel, type TagFacet, type TagTarget } from '@/components/tags/api';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { ModalForm } from '@/components/keep-draft';

type TagForm = { labelFr: string; labelAr?: string; description?: string; synonyms?: string[]; facet: TagFacet; slug?: string; sortOrder?: number };
const facetOptions = (Object.keys(FACET_LABELS) as TagFacet[]).map((f) => ({ value: f, label: FACET_LABELS[f] }));

function TagFormModal({ initial, facet, trigger }: { initial?: AdminTag; facet?: TagFacet; trigger: React.ReactElement }) {
  const [form] = Form.useForm<TagForm>();
  const save = useAction(
    (v: TagForm) => {
      const body = { labelFr: v.labelFr, facet: v.facet, labelAr: v.labelAr || null, description: v.description || null, synonyms: v.synonyms ?? [], ...(v.slug ? { slug: v.slug } : {}), ...(v.sortOrder !== undefined ? { sortOrder: v.sortOrder } : {}) };
      return initial ? api(`/api/admin/tags/${initial.id}`, { method: 'PATCH', body }) : api('/api/admin/tags', { body });
    },
    { success: 'Tag enregistré', invalidate: [['admin-tags'], ['tag-options']] },
  );
  return (
    <ModalForm<TagForm>
      draftId={initial?.id ?? `facette:${facet ?? ''}`}
      form={form}
      // Formulaire vide à chaque nouvelle création (sinon la saisie précédente réapparaît)
      onOpenChange={(open) => open && !initial && form.resetFields()}
      title={initial ? `Modifier « ${initial.labelFr} »` : 'Nouveau tag'}
      trigger={trigger}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { labelFr: initial.labelFr, labelAr: initial.labelAr ?? undefined, description: initial.description ?? undefined, synonyms: initial.synonyms, facet: initial.facet, slug: initial.slug, sortOrder: initial.sortOrder } : { facet: facet ?? 'theme' }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="labelFr" label="Libellé" rules={[{ required: true, min: 2, max: 60 }]} />
      <ProFormSelect name="facet" label="Facette" options={facetOptions} rules={[{ required: true }]} tooltip="Spécialité, compétence, thème, usage clinique ou espace : décide où le tag peut être utilisé." />
      {initial && initial.usageTotal > 0 ? <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Renommer garde l’ancien libellé comme synonyme : les recherches et les liens existants continuent de fonctionner." /> : null}
      <ProFormSelect name="synonyms" label="Synonymes" mode="tags" fieldProps={{ tokenSeparators: [','], open: false }} tooltip="Autres façons de l’écrire (recherche, rapprochement des saisies). 20 au plus." />
      <ProFormText name="labelAr" label="Libellé en arabe" fieldProps={{ dir: 'rtl' }} />
      <ProFormTextArea name="description" label="Description (page du tag)" fieldProps={{ maxLength: 300, showCount: true }} />
      <ProFormText name="slug" label="Adresse (slug)" tooltip="Page publique /tags/<adresse>. Laissez vide pour la générer." rules={[{ pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/, message: 'Minuscules, chiffres et tirets.' }]} />
      <ProFormDigit name="sortOrder" label="Ordre dans la facette" min={0} max={1000} />
    </ModalForm>
  );
}

type Preview = { source: { label: string }; target: { label: string }; byTarget: { target: TagTarget; moved: number; duplicates: number }[]; moved: number; duplicates: number; dropped: number };

/** Fusion A → B : choix du tag de destination, aperçu de l'impact, confirmation. */
function MergeModal({ tag, onClose }: { tag: AdminTag; onClose: () => void }) {
  const [targetId, setTargetId] = useState<string>();
  const [q, setQ] = useState('');
  const candidates = useAdminTags({ status: 'active', q, page: 1 });
  const preview = useQuery({ queryKey: ['tag-merge', tag.id, targetId], enabled: !!targetId, queryFn: () => api<Preview>(`/api/admin/tags/${tag.id}/merge-preview`, { query: { targetId } }) });
  const merge = useAction(() => api(`/api/admin/tags/${tag.id}/merge`, { body: { targetId } }), { success: 'Tags fusionnés', invalidate: [['admin-tags'], ['tag-options']], onSuccess: onClose });
  return (
    <Modal open title={`Fusionner « ${tag.labelFr} » dans…`} okText="Fusionner" cancelText="Annuler" okButtonProps={{ disabled: !preview.data, loading: merge.isPending, danger: true }} onOk={() => merge.mutate(undefined)} onCancel={onClose} destroyOnHidden>
      <Select
        showSearch
        filterOption={false}
        onSearch={setQ}
        style={{ width: '100%' }}
        placeholder="Tag de destination"
        value={targetId}
        onChange={setTargetId}
        data-testid="merge-target"
        options={(candidates.data?.items ?? []).filter((t) => t.id !== tag.id).map((t) => ({ value: t.id, label: `${t.labelFr} — ${FACET_LABELS[t.facet]} (${t.usageTotal})` }))}
      />
      {preview.data ? (
        <Descriptions size="small" column={1} style={{ marginTop: 16 }} bordered>
          {preview.data.byTarget.map((r) => (
            <Descriptions.Item key={r.target} label={TARGET_LABELS[r.target]}>
              {r.moved - r.duplicates} déplacé(s){r.duplicates ? `, ${r.duplicates} déjà présent(s)` : ''}
            </Descriptions.Item>
          ))}
          <Descriptions.Item label="Après la fusion">« {preview.data.source.label} » devient un synonyme de « {preview.data.target.label} » ; son ancienne page redirige.</Descriptions.Item>
          {preview.data.dropped ? <Descriptions.Item label="Attention">{preview.data.dropped} liaison(s) retirée(s) : la facette de destination n’est pas utilisable sur ces contenus.</Descriptions.Item> : null}
        </Descriptions>
      ) : preview.error ? (
        <Alert type="error" style={{ marginTop: 16 }} title={(preview.error as Error).message} />
      ) : null}
    </Modal>
  );
}

function TagsTab() {
  const { modal } = App.useApp();
  const [facet, setFacet] = useState<TagFacet | 'all'>('all');
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [merging, setMerging] = useState<AdminTag>();
  const tags = useAdminTags({ ...(facet === 'all' ? {} : { facet }), status, q, page });
  const act = useAction((v: { id: string; action: 'archive' | 'restore' | 'delete' }) => (v.action === 'delete' ? api(`/api/admin/tags/${v.id}`, { method: 'DELETE' }) : api(`/api/admin/tags/${v.id}/${v.action}`, { body: {} })), {
    success: 'Tag mis à jour',
    invalidate: [['admin-tags'], ['tag-options']],
  });
  return (
    <QueryState isPending={tags.isPending} error={tags.error}>
      <Space wrap style={{ marginBottom: 16 }}>
        <Segmented<TagFacet | 'all'> value={facet} onChange={(v) => (setFacet(v), setPage(1))} options={[{ value: 'all', label: 'Toutes' }, ...facetOptions]} />
        <Segmented value={status} onChange={(v) => (setStatus(v as typeof status), setPage(1))} options={[{ value: 'active', label: 'Actifs' }, { value: 'archived', label: 'Archivés' }, { value: 'all', label: 'Tous' }]} />
        <Input.Search allowClear placeholder="Rechercher (libellé, synonyme)" onSearch={(v) => (setQ(v), setPage(1))} style={{ width: 280 }} data-testid="tags-search" />
      </Space>
      <ProTable<AdminTag>
        rowKey="id"
        search={false}
        options={false}
        dataSource={tags.data?.items ?? []}
        pagination={{ current: page, pageSize: 50, total: tags.data?.total ?? 0, onChange: setPage, showSizeChanger: false }}
        toolBarRender={() => [<TagFormModal key="n" facet={facet === 'all' ? undefined : facet} trigger={<Button type="primary" data-testid="tag-new">Nouveau tag</Button>} />]}
        columns={[
          {
            title: 'Tag',
            dataIndex: 'labelFr',
            render: (_, t) => (
              <Space orientation="vertical" size={0}>
                <Space size={6} wrap>
                  <Typography.Text strong>{t.labelFr}</Typography.Text>
                  {t.status === 'archived' ? <Tag>{t.mergedInto ? `Fusionné → ${t.mergedInto}` : 'Archivé'}</Tag> : null}
                  {t.sourceKeys.length ? <Tag title={t.sourceKeys.join(', ')}>Lié aux listes</Tag> : null}
                </Space>
                {t.synonyms.length ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>Synonymes : {t.synonyms.join(', ')}</Typography.Text> : null}
              </Space>
            ),
          },
          { title: 'Facette', dataIndex: 'facet', width: 170, render: (_, t) => <Tag color={FACET_COLORS[t.facet]}>{FACET_LABELS[t.facet]}</Tag> },
          { title: 'Adresse', dataIndex: 'slug', width: 200, render: (_, t) => <Typography.Text code>{t.slug}</Typography.Text> },
          {
            title: 'Utilisation',
            dataIndex: 'usageTotal',
            width: 160,
            render: (_, t) =>
              t.usageTotal ? (
                <Space size={4} wrap>
                  {(Object.entries(t.usage) as [TagTarget, number][]).map(([k, n]) => (
                    <Tag key={k}>
                      {TARGET_LABELS[k]} : {n}
                    </Tag>
                  ))}
                </Space>
              ) : (
                <Typography.Text type="secondary">Aucune</Typography.Text>
              ),
          },
          {
            title: '',
            valueType: 'option',
            width: 260,
            render: (_, t) =>
              t.mergedInto
                ? []
                : [
                    <TagFormModal key="e" initial={t} trigger={<a>Modifier</a>} />,
                    t.status === 'active' ? (
                      <a key="m" onClick={() => setMerging(t)}>
                        Fusionner
                      </a>
                    ) : null,
                    t.status === 'active' ? (
                      <a key="a" onClick={() => act.mutate({ id: t.id, action: 'archive' })}>
                        Archiver
                      </a>
                    ) : (
                      <a key="r" onClick={() => act.mutate({ id: t.id, action: 'restore' })}>
                        Restaurer
                      </a>
                    ),
                    t.usageTotal === 0 ? (
                      <a key="d" onClick={() => modal.confirm({ title: `Supprimer « ${t.labelFr} » ?`, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => act.mutateAsync({ id: t.id, action: 'delete' }) })}>
                        Supprimer
                      </a>
                    ) : null,
                  ],
          },
        ]}
      />
      {merging ? <MergeModal tag={merging} onClose={() => setMerging(undefined)} /> : null}
    </QueryState>
  );
}

type LabelForm = { name: string; color: CrmColor };

function CrmLabelsTab() {
  const labels = useCrmLabels(true);
  const save = useAction((v: LabelForm & { id?: string }) => (v.id ? api(`/api/admin/crm-labels/${v.id}`, { method: 'PATCH', body: { name: v.name, color: v.color } }) : api('/api/admin/crm-labels', { body: { name: v.name, color: v.color } })), {
    success: 'Étiquette enregistrée',
    invalidate: [['crm-labels']],
  });
  const toggle = useAction((l: CrmLabel) => api(`/api/admin/crm-labels/${l.id}`, { method: 'PATCH', body: { archived: !l.archived } }), { success: 'Étiquette mise à jour', invalidate: [['crm-labels']] });
  const form = (initial?: CrmLabel) => (
    <ModalForm<LabelForm>
      title={initial ? `Modifier « ${initial.name} »` : 'Nouvelle étiquette'}
      trigger={initial ? <a>Modifier</a> : <Button type="primary">Nouvelle étiquette</Button>}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ?? { color: 'blue' }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, id: initial?.id });
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 40 }]} />
      <ProFormSelect name="color" allowClear={false} label="Couleur" options={(Object.keys(CRM_COLORS) as CrmColor[]).map((c) => ({ value: c, label: <Tag color={CRM_COLORS[c].antd}>{CRM_COLORS[c].label}</Tag> }))} />
    </ModalForm>
  );
  return (
    <QueryState isPending={labels.isPending} error={labels.error}>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Étiquettes internes de l’équipe commerciale (leads et comptes) : jamais visibles des clients ni du site." />
      <ProTable<CrmLabel>
        rowKey="id"
        search={false}
        options={false}
        pagination={false}
        dataSource={labels.data?.items ?? []}
        toolBarRender={() => [<span key="n">{form()}</span>]}
        columns={[
          { title: 'Étiquette', dataIndex: 'name', render: (_, l) => <Tag color={CRM_COLORS[l.color].antd}>{l.name}</Tag> },
          { title: 'Utilisation', dataIndex: 'usage', width: 140 },
          { title: 'Statut', dataIndex: 'archived', width: 120, render: (_, l) => (l.archived ? <Tag>Archivée</Tag> : <Tag color="green">Active</Tag>) },
          {
            title: '',
            valueType: 'option',
            width: 200,
            render: (_, l) => [
              <span key="e">{form(l)}</span>,
              <a key="a" onClick={() => toggle.mutate(l)}>
                {l.archived ? 'Restaurer' : 'Archiver'}
              </a>,
            ],
          },
        ]}
      />
    </QueryState>
  );
}

/** Contenus > Tags : vocabulaire commun (facettes, synonymes, fusion, archivage) et étiquettes internes du CRM. */
export default function TagsPage() {
  const me = useQuery({ queryKey: ['crm-labels-access'], queryFn: () => api('/api/admin/crm-labels').then(() => true, () => false), staleTime: 60_000 });
  return (
    <PageContainer title="Tags" content="Vocabulaire commun à toutes les rubriques : les utilisateurs choisissent dans cette liste ; seule l’équipe crée, renomme, fusionne ou archive.">
      <Tabs
        items={[
          { key: 'tags', label: 'Tags du site', children: <TagsTab /> },
          ...(me.data ? [{ key: 'crm', label: 'Étiquettes CRM', children: <CrmLabelsTab /> }] : []),
        ]}
      />
    </PageContainer>
  );
}
