'use client';

import { useCrmLabels } from '@/components/tags/api';
import { CrmLabelTags } from '@/components/tags/crm-label-select';
import { PageContainer, ProTable, type ActionType, type ProColumns } from '@ant-design/pro-components';
import { Badge, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef } from 'react';
import { leadContact, slaState } from '@/components/crm/lead-contact';
import { useStages } from '@/components/crm/use-crm';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { LEAD_TYPES, LEAD_RUBRICS } from '@/lib/labels';
import { useStaff } from '@/lib/staff';
import { pageQuery, pageResult } from '@/lib/table';
import type { Lead } from '@/lib/types';
import { ExampleTag } from '@/components/example-tag';

function LeadsTable() {
  const sp = useSearchParams();
  const ref = useRef<ActionType>(null);
  const stages = useStages();
  const staff = useStaff();
  const crmLabels = useCrmLabels();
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
    { title: 'Type', dataIndex: 'type', search: false, render: (_, l) => LEAD_TYPES[l.type] ?? l.type },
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
      valueEnum: { me: { text: 'Moi' }, none: { text: 'Non attribuée' }, ...Object.fromEntries(staff.options.map((o) => [o.value, { text: o.label }])) },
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
    { title: 'Créée le', dataIndex: 'createdAt', search: false, render: (_, l) => fmtDateTime(l.createdAt), width: 150 },
  ];
  return (
    <ProTable<Lead>
      actionRef={ref}
      rowKey="id"
      columns={columns}
      form={{ initialValues: { overdue: sp.get('overdue') ? 'true' : undefined } }}
      request={async (params) => {
        const p = pageQuery(params);
        const items = (
          await api<{ items: Lead[] }>('/api/admin/crm/leads', {
            query: { q: params.q, rubric: params.rubric, stage: params.stage, assignee: params.assignee, label: params.label, overdue: params.overdue === 'true' ? true : undefined, limit: p.limit, offset: p.offset },
          })
        ).items;
        return pageResult(items, p.current, p.pageSize);
      }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
      options={{ density: false, setting: false }}
      scroll={{ x: 1100 }}
      headerTitle="Demandes"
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
