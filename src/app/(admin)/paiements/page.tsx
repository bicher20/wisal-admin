'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Descriptions, Drawer, Input, Segmented, Space, Table, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { ExportButton } from '@/components/content/shared';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useCan } from '@/lib/session';
import { fmtCents, PAYABLE_TYPES, PAYMENT_STATUS } from '@/lib/rubrics';

type Payment = {
  id: string;
  reference: string;
  provider: string;
  payableType: string;
  payableId: string;
  userId: string | null;
  payerEmail: string | null;
  amountCents: number;
  currency: string;
  status: string;
  providerTransId: string | null;
  procReturnCode: string | null;
  failureReason: string | null;
  callbackCount: number;
  paidAt: string | null;
  expiresAt: string | null;
  refundedAt: string | null;
  refundNote: string | null;
  createdAt: string;
};
type PaymentEvent = { id: string; source: string; hashValid: boolean | null; outcome: string | null; payload: Record<string, unknown> | null; createdAt: string };

/** Crédits d'un pack remboursé (API du 23/12/2026) : repris au client, ou déjà dépensés donc non repris. */
type RefundResult = { refundDetails?: { creditsTaken?: number; creditsMissing?: number } };
const credits = (n: number) => `${n} crédit${n > 1 ? 's' : ''}`;
/** Ce que le remboursement change, selon ce qui a été payé. */
const REFUND_EFFECT: Record<string, string> = {
  supply_order: 'La commande porte la mention « Remboursée ». Si elle est déjà expédiée, le stock ne revient pas tout seul : remettez-le depuis la commande après contrôle du retour.',
  credit_pack: 'Les crédits non utilisés du pack sont repris au client ; ceux déjà dépensés ne le sont pas.',
};

const SOURCE: Record<string, string> = { init: 'Envoi vers la banque', callback: 'Rappel serveur CMI', ok: 'Retour client (succès)', fail: 'Retour client (échec)', expire: 'Abandon (délai dépassé)', refund: 'Remboursement' };

function Detail({ p, onDone }: { p: Payment; onDone: () => void }) {
  const can = useCan();
  const { modal, message } = App.useApp();
  const [note, setNote] = useState('');
  const events = useQuery({ queryKey: ['payment-events', p.id], queryFn: () => api<{ items: PaymentEvent[] }>(`/api/admin/payments/${p.id}/events`) });
  const refund = useAction(() => api<RefundResult>(`/api/admin/payments/${p.id}/refund`, { body: { note: note.trim() } }), {
    onSuccess: (r) => {
      const d = r?.refundDetails;
      if (!d) void message.success('Remboursement enregistré');
      else
        modal.info({
          title: 'Remboursement enregistré',
          okText: 'Fermer',
          content: `${credits(d.creditsTaken ?? 0)} repris au client.${d.creditsMissing ? ` ${credits(d.creditsMissing)} déjà dépensé${d.creditsMissing > 1 ? 's' : ''} : non repris.` : ''}`,
        });
      onDone();
    },
  });
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Descriptions
        bordered
        size="small"
        column={1}
        items={[
          { key: 'r', label: 'Référence (oid)', children: <Typography.Text code copyable>{p.reference}</Typography.Text> },
          { key: 's', label: 'Statut', children: <Tag color={PAYMENT_STATUS[p.status]?.color}>{PAYMENT_STATUS[p.status]?.label ?? p.status}</Tag> },
          { key: 'a', label: 'Montant', children: fmtCents(p.amountCents) },
          { key: 't', label: 'Objet', children: `${PAYABLE_TYPES[p.payableType] ?? p.payableType} · ${p.payableId}` },
          { key: 'e', label: 'Payeur', children: p.payerEmail ?? '—' },
          { key: 'tr', label: 'Transaction CMI', children: p.providerTransId ?? '—' },
          { key: 'c', label: 'Code retour banque', children: p.procReturnCode ?? '—' },
          ...(p.failureReason ? [{ key: 'f', label: 'Motif d’échec', children: p.failureReason }] : []),
          { key: 'cr', label: 'Créé le', children: fmtDateTime(p.createdAt) },
          { key: 'pa', label: 'Payé le', children: fmtDateTime(p.paidAt) },
          ...(p.status === 'created' ? [{ key: 'x', label: 'Abandon automatique', children: fmtDateTime(p.expiresAt) }] : []),
          ...(p.refundedAt ? [{ key: 'rf', label: 'Remboursé le', children: `${fmtDateTime(p.refundedAt)} — ${p.refundNote ?? ''}` }] : []),
        ]}
      />
      <div>
        <Typography.Title level={5}>Journal de la banque ({p.callbackCount} rappel(s))</Typography.Title>
        <QueryState isPending={events.isPending} error={events.error} rows={3}>
          <Table<PaymentEvent>
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={events.data?.items ?? []}
            expandable={{ expandedRowRender: (e) => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(e.payload, null, 2)}</pre>, rowExpandable: (e) => !!e.payload }}
            columns={[
              { title: 'Date', render: (_, e) => fmtDateTime(e.createdAt) },
              { title: 'Source', render: (_, e) => SOURCE[e.source] ?? e.source },
              { title: 'Signature', render: (_, e) => (e.hashValid === null ? '—' : e.hashValid ? <Tag color="success">Valide</Tag> : <Tag color="error">Invalide</Tag>) },
              { title: 'Résultat', render: (_, e) => e.outcome ?? '—' },
            ]}
          />
        </QueryState>
      </div>
      {p.status === 'paid' && can('can_manage_payments') && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Title level={5}>Remboursement</Typography.Title>
          <Typography.Text type="secondary">Effectuez d’abord le remboursement dans l’espace marchand CMI, puis constatez-le ici. {REFUND_EFFECT[p.payableType] ?? ''}</Typography.Text>
          <Input.TextArea rows={2} maxLength={500} showCount placeholder="Note : date et référence du remboursement CMI" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button
            danger
            disabled={note.trim().length < 5}
            loading={refund.isPending}
            onClick={() => modal.confirm({ title: `Constater le remboursement de ${fmtCents(p.amountCents)} ?`, content: 'Cette action est définitive et journalisée.', okText: 'Constater', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => refund.mutateAsync() })}
          >
            Marquer comme remboursé
          </Button>
        </Space>
      )}
    </Space>
  );
}

/** Paiements en ligne CMI : liste, journal de la banque, paiements abandonnés, remboursements constatés. */
export default function Payments() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState('');
  const [payableType, setPayableType] = useState<string | undefined>();
  const [open, setOpen] = useState<Payment | null>(null);
  const [q, setQ] = useState('');
  const [sum, setSum] = useState<{ total: number; amountCents: number } | null>(null);
  return (
    <PageContainer title="Paiements en ligne (CMI)">
      <ProTable<Payment>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status, payableType, q }}
        headerTitle={sum ? `${sum.total} paiement${sum.total > 1 ? 's' : ''} · ${fmtCents(sum.amountCents)}` : undefined}
        toolBarRender={() => [
          <ExportButton key="csv" path="/api/admin/ops/payments/export.csv" filters={{ status: status || undefined, payableType, q: q || undefined }} name="paiements" testId="export-payments" />,
          <Input.Search key="q" allowClear placeholder="Référence ou email" style={{ width: 220 }} onSearch={(v) => setQ(v.trim().length >= 2 ? v.trim() : '')} />,
          <Select key="t" allowClear aria-label="Objet" placeholder="Tous les objets" style={{ width: 200 }} value={payableType} onChange={setPayableType} options={Object.entries(PAYABLE_TYPES).map(([value, label]) => ({ value, label }))} />,
          <Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={[{ value: '', label: 'Tous' }, ...Object.entries(PAYMENT_STATUS).map(([value, s]) => ({ value, label: s.label }))]} />,
        ]}
        request={async (params) => {
          // Pagination complète : l'API renvoie le nombre total et la somme des montants pour les filtres choisis
          const r = await api<{ items: Payment[]; total: number; amountCents: number }>('/api/admin/payments', { query: { status, payableType, q: q || undefined, page: params.current ?? 1, pageSize: params.pageSize ?? 50 } });
          setSum({ total: r.total, amountCents: r.amountCents });
          return { data: r.items, success: true, total: r.total };
        }}
        pagination={{ defaultPageSize: 50, pageSizeOptions: [20, 50, 100], showSizeChanger: true, showTotal: (t) => `${t} au total` }}
        onRow={(p) => ({ onClick: () => setOpen(p), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Référence', dataIndex: 'reference', width: 200, render: (_, p) => <a>{p.reference}</a> },
          { title: 'Objet', dataIndex: 'payableType', width: 180, render: (_, p) => PAYABLE_TYPES[p.payableType] ?? p.payableType },
          { title: 'Payeur', dataIndex: 'payerEmail', ellipsis: true },
          { title: 'Montant', dataIndex: 'amountCents', width: 140, render: (_, p) => fmtCents(p.amountCents) },
          { title: 'Statut', dataIndex: 'status', width: 120, render: (_, p) => <Tag color={PAYMENT_STATUS[p.status]?.color}>{PAYMENT_STATUS[p.status]?.label ?? p.status}</Tag> },
          { title: 'Créé le', dataIndex: 'createdAt', width: 150, render: (_, p) => fmtDateTime(p.createdAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={640} title={open ? `Paiement ${open.reference}` : ''} destroyOnHidden>
        {open && (
          <Detail
            p={open}
            onDone={() => {
              setOpen(null);
              ref.current?.reload();
            }}
          />
        )}
      </Drawer>
    </PageContainer>
  );
}
