'use client';

import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Drawer, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { leadContact } from '@/components/crm/lead-contact';
import { FinanceDocuments } from '@/components/documents-list';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { LEAD_TYPES } from '@/lib/labels';
import { useDisplay } from '@/lib/display';
import { useStaff } from '@/lib/staff';
import { pageQuery, pageResult } from '@/lib/table';
import type { Lead } from '@/lib/types';

/** Demandes de financement (leads de la rubrique Finance) et leurs pièces justificatives. */
export default function FinanceAdmin() {
  const { leadType } = useDisplay();
  const leadTypeLabel = (t: string) => leadType(t, LEAD_TYPES);
  const staff = useStaff();
  const [docsFor, setDocsFor] = useState<Lead | null>(null);
  return (
    <PageContainer title="Financement — demandes">
      <ProTable<Lead>
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
        request={async (params) => {
          const p = pageQuery(params);
          const items = (await api<{ items: Lead[] }>('/api/admin/crm/leads', { query: { rubric: 'finance', q: params.q, limit: p.limit, offset: p.offset } })).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        columns={[
          { title: 'Recherche', dataIndex: 'q', hideInTable: true, fieldProps: { placeholder: 'Nom, email, téléphone, référence' } },
          {
            title: 'Demandeur',
            dataIndex: 'requester',
            search: false,
            render: (_, l) => {
              const c = leadContact(l);
              return (
                <Space orientation="vertical" size={0}>
                  <Link href={`/crm/${l.id}`}>{c.name}</Link>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {c.phone}
                  </Typography.Text>
                </Space>
              );
            },
          },
          { title: 'Référence', dataIndex: 'reference', search: false },
          { title: 'Type', dataIndex: 'type', search: false, render: (_, l) => leadTypeLabel(l.type) },
          { title: 'Étape', dataIndex: 'stageLabel', search: false, render: (_, l) => <Tag color="blue">{l.stageLabel}</Tag> },
          { title: 'Responsable', dataIndex: 'assigneeId', search: false, render: (_, l) => staff.name(l.assigneeId) },
          { title: 'Reçue le', dataIndex: 'createdAt', search: false, render: (_, l) => fmtDateTime(l.createdAt) },
          { title: '', valueType: 'option', render: (_, l) => [<a key="d" onClick={() => setDocsFor(l)}>Pièces</a>, <Link key="o" href={`/crm/${l.id}`}>Ouvrir</Link>] },
        ]}
      />
      <Drawer open={!!docsFor} onClose={() => setDocsFor(null)} title={docsFor ? `Pièces — ${docsFor.reference}` : ''} size={480}>
        {docsFor && <FinanceDocuments leadId={docsFor.id} />}
      </Drawer>
    </PageContainer>
  );
}
