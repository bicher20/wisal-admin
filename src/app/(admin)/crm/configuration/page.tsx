'use client';

import { ModalForm, PageContainer, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProTable } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Button, Tabs, Tag, Typography } from 'antd';
import { useLostReasons, useStages } from '@/components/crm/use-crm';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { LEAD_RUBRICS } from '@/lib/labels';
import { useCrmStaff } from '@/lib/staff';
import type { LostReason, RoutingRule, Stage } from '@/lib/types';

const KIND: Record<string, string> = { open: 'En cours', won: 'Gagnée', lost: 'Perdue' };
const keyRule = { pattern: /^[a-z_]{2,40}$/, message: 'Minuscules et « _ » uniquement (2 à 40 caractères).' };

function StageForm({ initial, trigger }: { initial?: Stage; trigger: React.ReactElement }) {
  const locked = !!initial?.active && (initial.isSystem ?? initial.key === 'new');
  const save = useAction((v: Omit<Stage, 'id'>) => api('/api/admin/crm/config/stages', { body: v }), { success: 'Étape enregistrée', invalidate: [['crm-stages']] });
  return (
    <ModalForm<Omit<Stage, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.label} »` : 'Nouvelle étape'}
      trigger={trigger}
      initialValues={initial ?? { kind: 'open', active: true, countsAsContact: false, position: 100 }}
      modalProps={{ destroyOnHidden: true }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, key: initial?.key ?? v.key });
        return true;
      }}
    >
      <ProFormText name="key" label="Identifiant" disabled={!!initial} rules={[{ required: true }, keyRule]} tooltip="Utilisé par l’API ; non modifiable ensuite." />
      <ProFormText name="label" label="Libellé" rules={[{ required: true, min: 2, max: 60 }]} />
      <ProFormDigit name="position" label="Ordre d’affichage" min={0} max={1000} rules={[{ required: true }]} />
      <ProFormSelect name="kind" label="Type" disabled={!!initial} options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} tooltip="Le type d’une étape existante ne change pas." />
      <ProFormSwitch name="countsAsContact" label="Compte comme premier contact (arrête le délai de rappel)" />
      {/* A10-1 : sans « Nouveau », plus aucune demande du site ne peut être enregistrée */}
      <ProFormSwitch name="active" label="Active" disabled={locked} extra={locked ? 'Étape indispensable au fonctionnement du site : elle ne peut pas être masquée.' : undefined} />
    </ModalForm>
  );
}

function LostReasonForm({ initial, trigger }: { initial?: LostReason; trigger: React.ReactElement }) {
  const save = useAction((v: Omit<LostReason, 'id'>) => api('/api/admin/crm/config/lost-reasons', { body: v }), { success: 'Motif enregistré', invalidate: [['crm-lost-reasons']] });
  return (
    <ModalForm<Omit<LostReason, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.label} »` : 'Nouveau motif de perte'}
      trigger={trigger}
      initialValues={initial ?? { active: true, excludeFromConversion: false, recontactAfterDays: null }}
      modalProps={{ destroyOnHidden: true }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, key: initial?.key ?? v.key, recontactAfterDays: v.recontactAfterDays ?? null });
        return true;
      }}
    >
      <ProFormText name="key" label="Identifiant" disabled={!!initial} rules={[{ required: true }, keyRule]} />
      <ProFormText name="label" label="Libellé" rules={[{ required: true, min: 2, max: 80 }]} />
      <ProFormSwitch name="excludeFromConversion" label="Exclure du taux de conversion (ex. doublon, faux contact)" />
      <ProFormDigit name="recontactAfterDays" label="Relancer après (jours, facultatif)" min={1} max={730} />
      <ProFormSwitch name="active" label="Actif" />
    </ModalForm>
  );
}

function RuleForm({ initial, trigger }: { initial?: RoutingRule; trigger: React.ReactElement }) {
  const staff = useCrmStaff();
  const save = useAction(
    (v: Omit<RoutingRule, 'id'>) => (initial ? api(`/api/admin/crm/config/routing-rules/${initial.id}`, { method: 'PATCH', body: v }) : api('/api/admin/crm/config/routing-rules', { body: v })),
    { success: 'Règle enregistrée', invalidate: [['crm-routing']] },
  );
  return (
    <ModalForm<Omit<RoutingRule, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? 'Modifier la règle' : 'Nouvelle règle d’attribution'}
      trigger={trigger}
      initialValues={initial ?? { priority: 100, active: true, city: null }}
      modalProps={{ destroyOnHidden: true }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, city: v.city?.trim() || null });
        return true;
      }}
    >
      <ProFormSelect name="rubric" label="Rubrique" rules={[{ required: true }]} options={Object.entries(LEAD_RUBRICS).map(([value, label]) => ({ value, label }))} />
      <ProFormText name="city" label="Ville (facultatif)" placeholder="Toutes les villes" />
      <ProFormSelect name="assigneeIds" label="Responsables (attribution à tour de rôle)" mode="multiple" rules={[{ required: true, message: 'Au moins une personne.' }]} options={staff.options} />
      <ProFormDigit name="priority" label="Priorité (plus petit = appliqué en premier)" min={0} max={1000} />
      <ProFormSwitch name="active" label="Active" />
    </ModalForm>
  );
}

/** Réglages du CRM : étapes du pipeline, motifs de perte, attribution automatique. */
export default function CrmConfig() {
  const stages = useStages();
  const reasons = useLostReasons();
  const staff = useCrmStaff();
  const rules = useQuery({ queryKey: ['crm-routing'], queryFn: async () => (await api<{ items: RoutingRule[] }>('/api/admin/crm/config/routing-rules')).items });
  return (
    <PageContainer title="Configuration du CRM">
      <QueryState isPending={stages.isPending} error={stages.error}>
        <Tabs
          items={[
            {
              key: 'stages',
              label: 'Étapes',
              children: (
                <ProTable<Stage>
                  rowKey="id"
                  search={false}
                  options={false}
                  pagination={false}
                  dataSource={[...(stages.data ?? [])].sort((a, b) => a.position - b.position)}
                  toolBarRender={() => [<StageForm key="new" trigger={<Button type="primary">Ajouter une étape</Button>} />]}
                  columns={[
                    { title: 'Ordre', dataIndex: 'position', width: 80 },
                    { title: 'Libellé', dataIndex: 'label' },
                    { title: 'Identifiant', dataIndex: 'key', render: (_, s) => <Typography.Text code>{s.key}</Typography.Text> },
                    { title: 'Type', dataIndex: 'kind', render: (_, s) => <Tag color={s.kind === 'won' ? 'success' : s.kind === 'lost' ? 'default' : 'blue'}>{KIND[s.kind]}</Tag> },
                    { title: 'Premier contact', dataIndex: 'countsAsContact', render: (_, s) => (s.countsAsContact ? 'Oui' : 'Non') },
                    { title: 'État', dataIndex: 'active', render: (_, s) => (s.active ? <Tag color="success">Active</Tag> : <Tag>Masquée</Tag>) },
                    { title: '', valueType: 'option', render: (_, s) => [<StageForm key="e" initial={s} trigger={<a>Modifier</a>} />] },
                  ]}
                />
              ),
            },
            {
              key: 'reasons',
              label: 'Motifs de perte',
              children: (
                <ProTable<LostReason>
                  rowKey="id"
                  search={false}
                  options={false}
                  pagination={false}
                  loading={reasons.isPending}
                  dataSource={reasons.data ?? []}
                  toolBarRender={() => [<LostReasonForm key="new" trigger={<Button type="primary">Ajouter un motif</Button>} />]}
                  columns={[
                    { title: 'Libellé', dataIndex: 'label' },
                    { title: 'Hors conversion', dataIndex: 'excludeFromConversion', render: (_, r) => (r.excludeFromConversion ? 'Oui' : 'Non') },
                    { title: 'Relance', dataIndex: 'recontactAfterDays', render: (_, r) => (r.recontactAfterDays ? `${r.recontactAfterDays} j` : '—') },
                    { title: 'État', dataIndex: 'active', render: (_, r) => (r.active ? <Tag color="success">Actif</Tag> : <Tag>Masqué</Tag>) },
                    { title: '', valueType: 'option', render: (_, r) => [<LostReasonForm key="e" initial={r} trigger={<a>Modifier</a>} />] },
                  ]}
                />
              ),
            },
            {
              key: 'routing',
              label: 'Attribution automatique',
              children: (
                <ProTable<RoutingRule>
                  rowKey="id"
                  search={false}
                  options={false}
                  pagination={false}
                  loading={rules.isPending}
                  dataSource={rules.data ?? []}
                  headerTitle={<Typography.Text type="secondary">Une nouvelle demande est attribuée par la première règle active qui correspond (rubrique, puis ville).</Typography.Text>}
                  toolBarRender={() => [<RuleForm key="new" trigger={<Button type="primary">Ajouter une règle</Button>} />]}
                  columns={[
                    { title: 'Rubrique', dataIndex: 'rubric', render: (_, r) => LEAD_RUBRICS[r.rubric] ?? r.rubric },
                    { title: 'Ville', dataIndex: 'city', render: (_, r) => r.city ?? 'Toutes' },
                    { title: 'Responsables', dataIndex: 'assigneeIds', render: (_, r) => r.assigneeIds.map((id) => <Tag key={id}>{staff.name(id)}</Tag>) },
                    { title: 'Priorité', dataIndex: 'priority', width: 90 },
                    { title: 'État', dataIndex: 'active', render: (_, r) => (r.active ? <Tag color="success">Active</Tag> : <Tag>Inactive</Tag>) },
                    { title: '', valueType: 'option', render: (_, r) => [<RuleForm key="e" initial={r} trigger={<a>Modifier</a>} />] },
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
