'use client';

import { useCrmLabels } from '@/components/tags/api';
import { CrmLabelTags } from '@/components/tags/crm-label-select';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Badge, Button, Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { ExportButton, useBulk } from '@/components/content/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { FirstResponseTag } from '@/components/crm/first-response';
import { leadContact, slaState } from '@/components/crm/lead-contact';
import { TRANSFERRED } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStages } from '@/components/crm/use-crm';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { LEAD_TYPES, LEAD_RUBRICS } from '@/lib/labels';
import { useDisplay } from '@/lib/display';
import { useCrmStaff } from '@/lib/staff';
import { pageQuery, pageResultWithTotal } from '@/lib/table';
import type { Lead } from '@/lib/types';
import { ExampleTag } from '@/components/example-tag';

function LeadsTable() {
  const { leadType } = useDisplay();
  const leadTypeLabel = (t: string) => leadType(t, LEAD_TYPES);
  const sp = useSearchParams();
  // Responsable demandé dans l'adresse : peut être un compte désactivé, absent des commerciaux proposés
  const asked = sp.get('assignee') ?? undefined;
  const ref = useRef<ActionType>(null);
  const stages = useStages();
  const staff = useCrmStaff();
  const crmLabels = useCrmLabels();
  const lost = useLostReasons();
  const bulk = useBulk();
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [assignee, setAssignee] = useState<string | undefined>();
  const [stage, setStage] = useState<string | undefined>();
  const [lostReason, setLostReason] = useState<string | undefined>();
  const stageKind = (stages.data ?? []).find((s) => s.key === stage)?.kind;
  const done = () => {
    setSelected([]);
    ref.current?.reload();
  };
  const columns: ProColumns<Lead>[] = [
    { title: 'Recherche', dataIndex: 'q', hideInTable: true, fieldProps: { placeholder: 'Nom, email, téléphone, référence' } },
    {
      title: 'Demandeur',
      dataIndex: 'requester',
      search: false,
      render: (_, l) => {
        const c = leadContact(l);
        return (
          <Space orientation="vertical" size={0}>
            <Link href={`/crm/${l.id}`}>
              <Typography.Text strong>{c.name}</Typography.Text>
            </Link>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {[c.phone, c.email].filter(Boolean).join(' · ')}
            </Typography.Text>
            {c.guest && <Tag color="gold">Sans compte</Tag>}
          </Space>
        );
      },
    },
    { title: 'Référence', dataIndex: 'reference', search: false, copyable: true, width: 170, render: (dom, l) => <>{dom}<ExampleTag row={l} /></> },
    { title: 'Rubrique', dataIndex: 'rubric', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(LEAD_RUBRICS).map(([k, v]) => [k, { text: v }])), width: 110 },
    { title: 'Type', dataIndex: 'type', search: false, render: (_, l) => leadTypeLabel(l.type) },
    { title: 'Ville', dataIndex: 'city', search: false },
    {
      title: 'Étiquettes',
      dataIndex: 'label',
      valueType: 'select',
      fieldProps: { options: (crmLabels.data?.items ?? []).map((x) => ({ value: x.id, label: x.name })), placeholder: 'Toutes' },
      render: (_, l) => <CrmLabelTags labels={l.labels} />,
    },
    {
      title: 'Étape',
      dataIndex: 'stage',
      valueType: 'select',
      valueEnum: Object.fromEntries((stages.data ?? []).map((s) => [s.key, { text: s.label }])),
      render: (_, l) => <Tag color={l.stageKind === 'won' ? 'success' : l.stageKind === 'lost' ? 'default' : 'blue'}>{l.stageLabel}</Tag>,
    },
    {
      title: 'Responsable',
      dataIndex: 'assignee',
      valueType: 'select',
      valueEnum: { me: { text: 'Moi' }, none: { text: 'Non attribuée' }, ...Object.fromEntries(staff.options.map((o) => [o.value, { text: o.label }])), ...(asked && !staff.options.some((o) => o.value === asked) && !['me', 'none'].includes(asked) ? { [asked]: { text: staff.name(asked) } } : {}) },
      render: (_, l) => staff.name(l.assigneeId),
    },
    {
      title: 'Rappel',
      dataIndex: 'overdue',
      valueType: 'select',
      valueEnum: { true: { text: 'En retard uniquement' } },
      render: (_, l) => {
        const s = slaState(l);
        return s === 'done' ? <Badge status="success" text="Contacté" /> : s === 'late' ? <Badge status="error" text="En retard" /> : <Badge status="processing" text={`Avant ${fmtDateTime(l.slaDueAt)}`} />;
      },
    },
    {
      // Tri côté serveur (paramètre `sort` de l'API) : délai en heures ouvrées, demandes sans réponse en dernier
      title: '1re réponse',
      dataIndex: 'firstResponseMinutes',
      search: false,
      sorter: true,
      tooltip: 'Délai en heures ouvrées entre la demande et le premier appel, e-mail ou WhatsApp enregistré.',
      render: (_, l) => <FirstResponseTag lead={l} />,
      width: 130,
    },
    { title: 'Créée le', dataIndex: 'createdAt', search: false, render: (_, l) => fmtDateTime(l.createdAt), width: 150 },
  ];
  return (
    <ProTable<Lead>
      actionRef={ref}
      rowKey="id"
      columns={columns}
      form={{ initialValues: { overdue: sp.get('overdue') ? 'true' : undefined, assignee: asked, stage: sp.get('stage') ?? undefined } }}
      request={async (params, sorter) => {
        const p = pageQuery(params);
        const f = { q: params.q, rubric: params.rubric, stage: params.stage, assignee: params.assignee, label: params.label, overdue: params.overdue === 'true' ? true : undefined };
        setFilters({ ...f, overdue: f.overdue ? 'true' : undefined });
        const order = sorter?.firstResponseMinutes;
        const sort = order === 'ascend' ? 'first_response_asc' : order === 'descend' ? 'first_response_desc' : undefined;
        // L'API du CRM renvoie le vrai total : pagination exacte (repli sur l'estimation si absent)
        const res = await api<{ items: Lead[]; total?: number }>('/api/admin/crm/leads', {
          query: { ...f, sort, limit: p.limit, offset: p.offset },
        });
        return pageResultWithTotal(res, p.current, p.pageSize);
      }}
      pagination={{ pageSize: 20, showSizeChanger: false, showTotal: (total) => `${total} demande${total > 1 ? 's' : ''}` }}
      search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
      options={{ density: false, setting: false }}
      scroll={{ x: 1230 }}
      headerTitle="Demandes"
      rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
      tableAlertRender={false}
      toolBarRender={() => [<ExportButton key="csv" path="/api/admin/ops/leads/export.csv" filters={filters} selected={selected} name="leads" testId="export-leads" />]}
      tableExtraRender={() =>
        selected.length > 0 && (
          <Space wrap data-testid="bulk-bar">
            <Typography.Text strong>{selected.length} sélectionnée(s)</Typography.Text>
            <Space.Compact>
              <Select allowClear placeholder="Attribuer à…" style={{ width: 200 }} value={assignee} onChange={setAssignee} options={[{ value: 'none', label: 'Personne (retirer)' }, ...staff.options]} />
              <Button disabled={!assignee} onClick={() => bulk({ title: `Attribuer ${selected.length} demande(s) ?`, okText: 'Attribuer', path: '/api/admin/ops/leads/bulk', body: () => ({ ids: selected, action: 'assign', assigneeId: assignee === 'none' ? null : assignee }), onDone: done })} data-testid="bulk-assign">
                Attribuer
              </Button>
            </Space.Compact>
            <Space.Compact>
              <Select allowClear placeholder="Passer à l’étape…" style={{ width: 200 }} value={stage} onChange={setStage} options={(stages.data ?? []).filter((s) => s.key !== TRANSFERRED).map((s) => ({ value: s.key, label: s.label }))} />
              {stageKind === 'lost' && <Select placeholder="Motif de perte" style={{ width: 180 }} value={lostReason} onChange={setLostReason} options={(lost.data ?? []).map((r) => ({ value: r.key, label: r.label }))} />}
              <Button disabled={!stage || (stageKind === 'lost' && !lostReason)} onClick={() => bulk({ title: `Changer l’étape de ${selected.length} demande(s) ?`, okText: 'Appliquer', path: '/api/admin/ops/leads/bulk', body: () => ({ ids: selected, action: 'stage', stage, ...(stageKind === 'lost' ? { lostReason } : {}) }), onDone: done })} data-testid="bulk-stage">
                Appliquer
              </Button>
            </Space.Compact>
            {(stages.data ?? []).some((s) => s.key === TRANSFERRED) && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Une transmission se fait demande par demande : elle nomme un partenaire accepté par le client.</Typography.Text>}
            <Button size="small" type="link" onClick={() => setSelected([])}>
              Désélectionner
            </Button>
          </Space>
        )
      }
    />
  );
}

export default function Page() {
  return (
    <PageContainer title="Toutes les demandes">
      <Suspense>
        <LeadsTable />
      </Suspense>
    </PageContainer>
  );
}
