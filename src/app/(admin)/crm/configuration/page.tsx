'use client';

import { ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Tabs, Tag, Typography } from 'antd';
import { useLostReasons, useStages } from '@/components/crm/use-crm';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { NOTHING, stillThere, useWholeEdit } from '@/lib/changes';
import { useAction } from '@/lib/hooks';
import { LEAD_RUBRICS } from '@/lib/labels';
import { useCrmStaff } from '@/lib/staff';
import type { LostReason, RoutingRule, Stage } from '@/lib/types';
import { ModalForm } from '@/components/keep-draft';

const KIND: Record<string, string> = { open: 'En cours', won: 'Gagnée', lost: 'Perdue' };
const keyRule = { pattern: /^[a-z_]{2,40}$/, message: 'Minuscules et « _ » uniquement (2 à 40 caractères).' };

const stageFields = (s: Omit<Stage, 'id'>) => ({ key: s.key, label: s.label, position: s.position, kind: s.kind, countsAsContact: s.countsAsContact, active: s.active });
const reasonFields = (r: Omit<LostReason, 'id'>) => ({ key: r.key, label: r.label, excludeFromConversion: r.excludeFromConversion, recontactAfterDays: r.recontactAfterDays ?? null, active: r.active });
const ruleFields = (r: Omit<RoutingRule, 'id'>) => ({ rubric: r.rubric, city: r.city?.trim() || null, assigneeIds: r.assigneeIds, priority: r.priority, active: r.active });

function StageForm({ initial, trigger }: { initial?: Stage; trigger: React.ReactElement }) {
  const locked = !!initial?.active && (initial.isSystem ?? initial.key === 'new');
  const qc = useQueryClient();
  const edit = useWholeEdit(initial && stageFields(initial), { label: 'Libellé', position: 'Ordre d’affichage', countsAsContact: 'Compte comme premier contact', active: 'Active' }, () => void qc.invalidateQueries({ queryKey: ['crm-stages'] }));
  const save = useAction(
    async (v: Omit<Stage, 'id'>) => {
      const diff = await edit.merge(stageFields(v), async () => stageFields(stillThere((await api<{ items: Stage[] }>('/api/admin/crm/config/stages')).items, initial!.id)));
      return diff && api('/api/admin/crm/config/stages', { body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Étape enregistrée'), invalidate: [['crm-stages']], onError: edit.onError },
  );
  return (
    <ModalForm<Omit<Stage, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.label} »` : 'Nouvelle étape'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
      initialValues={initial ?? { kind: 'open', active: true, countsAsContact: false, position: 100 }}
      modalProps={{ destroyOnHidden: true }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, key: initial?.key ?? v.key });
        return true;
      }}
    >
      <ProFormText name="key" label="Identifiant" disabled={!!initial} rules={[{ required: true }, keyRule]} tooltip="Sert de référence interne ; non modifiable ensuite." />
      <ProFormText name="label" label="Libellé" rules={[{ required: true, min: 2, max: 60 }]} />
      <ProFormDigit name="position" label="Ordre d’affichage" min={0} max={1000} rules={[{ required: true }]} />
      <ProFormSelect name="kind" label="Type" disabled={!!initial} options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} tooltip="Le type d’une étape existante ne change pas." />
      <ProFormSwitch name="countsAsContact" label="Compte comme premier contact (arrête le délai de rappel)" />
      {/* A10-1 : étapes système ; sans « Nouveau », plus aucune demande du site ne peut être enregistrée */}
      <ProFormSwitch name="active" label="Active" disabled={locked} extra={locked ? 'Étape d’origine de Wisal : elle ne peut pas être masquée.' : undefined} />
    </ModalForm>
  );
}

function LostReasonForm({ initial, trigger }: { initial?: LostReason; trigger: React.ReactElement }) {
  const qc = useQueryClient();
  const edit = useWholeEdit(initial && reasonFields(initial), { label: 'Libellé', excludeFromConversion: 'Exclure du taux de conversion', recontactAfterDays: 'Relancer après', active: 'Actif' }, () => void qc.invalidateQueries({ queryKey: ['crm-lost-reasons'] }));
  const save = useAction(
    async (v: Omit<LostReason, 'id'>) => {
      const diff = await edit.merge(reasonFields(v), async () => reasonFields(stillThere((await api<{ items: LostReason[] }>('/api/admin/crm/config/lost-reasons')).items, initial!.id)));
      return diff && api('/api/admin/crm/config/lost-reasons', { body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Motif enregistré'), invalidate: [['crm-lost-reasons']], onError: edit.onError },
  );
  return (
    <ModalForm<Omit<LostReason, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.label} »` : 'Nouveau motif de perte'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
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
  const qc = useQueryClient();
  const edit = useWholeEdit(initial && ruleFields(initial), { rubric: 'Rubrique', city: 'Ville', assigneeIds: 'Responsables', priority: 'Priorité', active: 'Active' }, () => void qc.invalidateQueries({ queryKey: ['crm-routing'] }));
  const save = useAction(
    async (v: Omit<RoutingRule, 'id'>) => {
      if (!initial) return api('/api/admin/crm/config/routing-rules', { body: v });
      const diff = await edit.merge(ruleFields(v), async () => ruleFields(stillThere((await api<{ items: RoutingRule[] }>('/api/admin/crm/config/routing-rules')).items, initial.id)));
      return diff && api(`/api/admin/crm/config/routing-rules/${initial.id}`, { method: 'PATCH', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Règle enregistrée'), invalidate: [['crm-routing']], onError: edit.onError },
  );
  return (
    <ModalForm<Omit<RoutingRule, 'id'>>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? 'Modifier la règle' : 'Nouvelle règle d’attribution'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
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
