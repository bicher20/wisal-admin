'use client';

import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Descriptions, Drawer, Input, Segmented, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { fmtCents } from '@/lib/rubrics';

type QuoteRow = {
  id: string;
  number: string;
  createdAt: string;
  validUntil: string;
  expired: boolean;
  customer: { userId: string; name: string; email: string; phone: string | null };
  linesCount: number;
  itemsCount: number;
  totalTtcCents: number;
  totalHtCents: number;
  totalVatCents: number;
};
type QuoteLine = { productName: string; variantLabel: string; sku: string; unitPriceCents: number; qty: number; lineTotalCents: number; vatRateBp?: number };
type QuoteDetail = {
  quote: { id: string; number: string; lines: QuoteLine[]; subtotalCents: number; validUntil: string; createdAt: string };
  customer: { name: string; email: string; phone?: string };
  vat: { rates: { rateBp: number; htCents: number; vatCents: number; ttcCents: number }[]; totalHtCents: number; totalVatCents: number; totalTtcCents: number };
};

const STATUS: Record<string, string> = { '': 'Tous', valid: 'En cours de validité', expired: 'Expirés' };
const pdfUrl = (id: string) => `${env.NEXT_PUBLIC_API_URL}/api/admin/supply/quotes/${id}/pdf`;
const pct = (bp: number) => `${bp / 100} %`;

function Detail({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['supply-quote', id], queryFn: () => api<QuoteDetail>(`/api/admin/supply/quotes/${id}`) });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && (
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Descriptions
            bordered
            size="small"
            column={1}
            items={[
              { key: 'n', label: 'Devis', children: <Typography.Text code copyable>{q.data.quote.number}</Typography.Text> },
              { key: 'c', label: 'Client', children: [q.data.customer.name, q.data.customer.email, q.data.customer.phone].filter(Boolean).join(' · ') },
              { key: 'd', label: 'Émis le', children: fmtDateTime(q.data.quote.createdAt) },
              { key: 'v', label: 'Valable jusqu’au', children: fmtDateTime(q.data.quote.validUntil) },
            ]}
          />
          <Table<QuoteLine>
            rowKey="sku"
            size="small"
            pagination={false}
            dataSource={q.data.quote.lines}
            columns={[
              { title: 'Désignation', render: (_, l) => `${l.productName} — ${l.variantLabel}` },
              { title: 'TVA', width: 70, render: (_, l) => pct(l.vatRateBp ?? 2000) },
              { title: 'Qté', width: 60, dataIndex: 'qty' },
              { title: 'P.U. TTC', width: 120, render: (_, l) => fmtCents(l.unitPriceCents) },
              { title: 'Total TTC', width: 120, render: (_, l) => fmtCents(l.lineTotalCents) },
            ]}
          />
          <Descriptions
            size="small"
            column={1}
            items={[
              { key: 'ht', label: 'Total HT', children: fmtCents(q.data.vat.totalHtCents) },
              ...q.data.vat.rates.map((r) => ({ key: `t${r.rateBp}`, label: `TVA ${pct(r.rateBp)}`, children: fmtCents(r.vatCents) })),
              { key: 'ttc', label: 'Total TTC (hors livraison)', children: <strong>{fmtCents(q.data.vat.totalTtcCents)}</strong> },
            ]}
          />
          <a href={pdfUrl(id)} target="_blank" rel="noreferrer">
            Télécharger le PDF (identique à celui du client)
          </a>
        </Space>
      )}
    </QueryState>
  );
}

/** Supply : devis demandés par les clients (prix TTC figés, ventilation HT / TVA). Lecture : équipe commerciale. */
export default function SupplyQuotes() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<QuoteRow | null>(null);
  return (
    <PageContainer title="Fournitures — devis">
      <ProTable<QuoteRow>
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status, q }}
        toolBarRender={() => [
          <Input.Search key="q" allowClear placeholder="N° de devis ou client" style={{ width: 240 }} onSearch={(v) => setQ(v.trim().length >= 2 ? v.trim() : '')} />,
          <Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />,
        ]}
        request={async (params) => {
          const r = await api<{ items: QuoteRow[]; total: number }>('/api/admin/supply/quotes', { query: { status: status || undefined, q: q || undefined, page: params.current ?? 1, pageSize: params.pageSize ?? 20 } });
          return { data: r.items, success: true, total: r.total };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `${t} devis` }}
        onRow={(r) => ({ onClick: () => setOpen(r), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Devis', dataIndex: 'number', width: 160, render: (_, r) => <a>{r.number}</a> },
          { title: 'Client', dataIndex: ['customer', 'name'], ellipsis: true, render: (_, r) => `${r.customer.name} · ${r.customer.email}` },
          { title: 'Articles', dataIndex: 'itemsCount', width: 90 },
          { title: 'Total HT', dataIndex: 'totalHtCents', width: 130, render: (_, r) => fmtCents(r.totalHtCents) },
          { title: 'TVA', dataIndex: 'totalVatCents', width: 120, render: (_, r) => fmtCents(r.totalVatCents) },
          { title: 'Total TTC', dataIndex: 'totalTtcCents', width: 130, render: (_, r) => <strong>{fmtCents(r.totalTtcCents)}</strong> },
          { title: 'Émis le', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
          { title: 'Validité', dataIndex: 'validUntil', width: 120, render: (_, r) => (r.expired ? <Tag>Expiré</Tag> : <Tag color="success">Valable</Tag>) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={720} title={open ? `Devis ${open.number}` : ''} destroyOnHidden>
        {open && <Detail id={open.id} />}
      </Drawer>
    </PageContainer>
  );
}
