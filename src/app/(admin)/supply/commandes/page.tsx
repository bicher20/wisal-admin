'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Descriptions, Drawer, Input, Segmented, Select, Space, Table, Tag, Timeline, Typography } from 'antd';
import { useRef, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { ExportButton, useBulk } from '@/components/content/shared';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { fmtCents, ORDER_STATUS, ORDER_TRANSITIONS } from '@/lib/rubrics';

type OrderRow = { id: string; code: string; status: string; paymentMethod: 'cod' | 'cmi'; paymentState: string; firstName: string; lastName: string; city: string; phone: string; totalCents: number; createdAt: string };
type OrderDetail = {
  code: string;
  status: string;
  paymentMethod: 'cod' | 'cmi';
  paymentState: string;
  createdAt: string;
  contact: { firstName: string; lastName: string; email: string; phone: string };
  shipping: { address: string; city: string; postalCode: string | null; trackingNumber: string | null };
  items: { productName: string; variantLabel: string; sku: string; unitPriceCents: number; qty: number; lineTotalCents: number }[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  promoCode: string | null;
  cancelReason: string | null;
  note: string | null;
  history: { status: string; note: string | null; at: string }[];
};

const PAYMENT_STATE: Record<string, { label: string; color: string }> = {
  unpaid: { label: 'À encaisser', color: 'gold' },
  pending: { label: 'Paiement en cours', color: 'gold' },
  paid: { label: 'Payée', color: 'success' },
  failed: { label: 'Paiement refusé', color: 'error' },
  refunded: { label: 'Remboursée', color: 'purple' },
};
const ACTION_LABEL: Record<string, string> = { confirmed: 'Confirmer la commande', shipped: 'Marquer expédiée', delivered: 'Marquer livrée', cancelled: 'Annuler la commande' };

function OrderPanel({ code, onChanged }: { code: string; onChanged: () => void }) {
  const { modal } = App.useApp();
  const q = useQuery({ queryKey: ['supply-order', code], queryFn: () => api<OrderDetail>(`/api/admin/supply/orders/${code}`) });
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState('');
  const setStatus = useAction((status: string) => api(`/api/admin/supply/orders/${code}/status`, { body: { status, ...(note.trim() ? { note: note.trim() } : {}), ...(status === 'shipped' && tracking.trim() ? { trackingNumber: tracking.trim() } : {}) } }), {
    success: (r) => `Commande ${ORDER_STATUS[(r as { status: string }).status]?.label.toLowerCase() ?? 'mise à jour'}`,
    invalidate: [['supply-order', code]],
    onSuccess: () => {
      setNote('');
      onChanged();
    },
  });
  const o = q.data;
  const next = o ? (ORDER_TRANSITIONS[o.status] ?? []) : [];
  const run = (s: string) =>
    s === 'cancelled'
      ? modal.confirm({ title: 'Annuler cette commande ?', content: 'Le stock et le code promo sont rendus ; le client est prévenu par email.', okText: 'Annuler la commande', cancelText: 'Retour', okButtonProps: { danger: true }, onOk: () => setStatus.mutateAsync(s) })
      : setStatus.mutate(s);
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {o && (
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Descriptions
            bordered
            size="small"
            column={2}
            items={[
              { key: 's', label: 'Statut', children: <Tag color={ORDER_STATUS[o.status]?.color}>{ORDER_STATUS[o.status]?.label ?? o.status}</Tag> },
              { key: 'p', label: 'Paiement', children: <Space>{o.paymentMethod === 'cod' ? 'À la livraison' : 'Carte (CMI)'}<Tag color={PAYMENT_STATE[o.paymentState]?.color}>{PAYMENT_STATE[o.paymentState]?.label ?? o.paymentState}</Tag></Space> },
              { key: 'c', label: 'Client', children: `${o.contact.firstName} ${o.contact.lastName}` },
              { key: 't', label: 'Téléphone', children: <a href={`tel:${o.contact.phone}`}>{o.contact.phone}</a> },
              { key: 'e', label: 'Email', children: o.contact.email, span: 2 },
              { key: 'a', label: 'Livraison', children: [o.shipping.address, o.shipping.postalCode, o.shipping.city].filter(Boolean).join(', '), span: 2 },
              ...(o.shipping.trackingNumber ? [{ key: 'tr', label: 'Suivi', children: o.shipping.trackingNumber, span: 2 }] : []),
              ...(o.note ? [{ key: 'n', label: 'Note du client', children: o.note, span: 2 }] : []),
              ...(o.cancelReason ? [{ key: 'x', label: 'Motif d’annulation', children: o.cancelReason, span: 2 }] : []),
            ]}
          />
          <Table
            rowKey="sku"
            size="small"
            pagination={false}
            dataSource={o.items}
            columns={[
              { title: 'Article', render: (_, i) => `${i.productName} — ${i.variantLabel}` },
              { title: 'SKU', dataIndex: 'sku' },
              { title: 'Qté', dataIndex: 'qty', width: 60 },
              { title: 'Prix unitaire', render: (_, i) => fmtCents(i.unitPriceCents) },
              { title: 'Total', render: (_, i) => fmtCents(i.lineTotalCents) },
            ]}
            summary={() => (
              <>
                <Table.Summary.Row><Table.Summary.Cell index={0} colSpan={4}>Sous-total</Table.Summary.Cell><Table.Summary.Cell index={1}>{fmtCents(o.subtotalCents)}</Table.Summary.Cell></Table.Summary.Row>
                {o.discountCents > 0 && <Table.Summary.Row><Table.Summary.Cell index={0} colSpan={4}>Remise {o.promoCode ? `(${o.promoCode})` : ''}</Table.Summary.Cell><Table.Summary.Cell index={1}>− {fmtCents(o.discountCents)}</Table.Summary.Cell></Table.Summary.Row>}
                <Table.Summary.Row><Table.Summary.Cell index={0} colSpan={4}>Livraison</Table.Summary.Cell><Table.Summary.Cell index={1}>{o.shippingCents ? fmtCents(o.shippingCents) : 'Offerte'}</Table.Summary.Cell></Table.Summary.Row>
                <Table.Summary.Row><Table.Summary.Cell index={0} colSpan={4}><strong>Total TTC</strong></Table.Summary.Cell><Table.Summary.Cell index={1}><strong>{fmtCents(o.totalCents)}</strong></Table.Summary.Cell></Table.Summary.Row>
              </>
            )}
          />
          {next.length > 0 && (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Typography.Title level={5}>Traitement</Typography.Title>
              {o.status === 'pending' && o.paymentMethod === 'cod' && <Typography.Text type="secondary">Paiement à la livraison : appelez le client pour confirmer avant préparation (pratique courante au Maroc, limite les refus à la livraison).</Typography.Text>}
              {o.status === 'pending' && o.paymentMethod === 'cmi' && o.paymentState !== 'paid' && <Typography.Text type="warning">Paiement par carte non encore reçu.</Typography.Text>}
              {next.includes('shipped') && <Input placeholder="Numéro de suivi du transporteur (facultatif)" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={80} />}
              <Input.TextArea rows={2} maxLength={500} placeholder="Note interne ou pour le client (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} />
              <Space wrap>
                {next.map((s) => (
                  <Button key={s} type={s === 'cancelled' ? 'default' : 'primary'} danger={s === 'cancelled'} loading={setStatus.isPending} onClick={() => run(s)}>
                    {ACTION_LABEL[s] ?? s}
                  </Button>
                ))}
              </Space>
            </Space>
          )}
          <div>
            <Typography.Title level={5}>Historique</Typography.Title>
            <Timeline items={o.history.map((h) => ({ color: ORDER_STATUS[h.status]?.color === 'success' ? 'green' : 'blue', content: <><Typography.Text strong>{ORDER_STATUS[h.status]?.label ?? h.status}</Typography.Text> — {fmtDateTime(h.at)}{h.note && <div>{h.note}</div>}</> }))} />
          </div>
        </Space>
      )}
    </QueryState>
  );
}

/** Supply : commandes, confirmation des paiements à la livraison, expédition et suivi. */
export default function SupplyOrders() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<string>('pending');
  const [paiement, setPaiement] = useState<'cod' | 'cmi' | undefined>();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<OrderRow[]>([]);
  const bulk = useBulk();
  const next = ['confirmed', 'shipped', 'delivered', 'cancelled'] as const;
  return (
    <PageContainer title="Fournitures — commandes">
      {selected.length > 0 && (
        <Space wrap style={{ marginBottom: 12 }} data-testid="bulk-bar">
          <Typography.Text strong>{selected.length} commande(s) sélectionnée(s)</Typography.Text>
          {next.map((st) => (
            <Button
              key={st}
              size="small"
              danger={st === 'cancelled'}
              disabled={!selected.some((o) => ORDER_TRANSITIONS[o.status]?.includes(st))}
              onClick={() =>
                bulk({
                  title: `Passer ${selected.length} commande(s) à « ${ORDER_STATUS[st]?.label} » ?`,
                  content: 'Les commandes dont l’étape ne le permet pas sont refusées une par une ; chaque client reçoit l’e-mail de suivi habituel.',
                  okText: ORDER_STATUS[st]?.label ?? st,
                  danger: st === 'cancelled',
                  path: '/api/admin/ops/supply-orders/bulk',
                  body: () => ({ codes: selected.map((o) => o.code), status: st }),
                  onDone: () => {
                    setSelected([]);
                    ref.current?.reload();
                  },
                })
              }
              data-testid={`bulk-order-${st}`}
            >
              {ORDER_STATUS[st]?.label}
            </Button>
          ))}
          <Button size="small" type="link" onClick={() => setSelected([])}>
            Désélectionner
          </Button>
        </Space>
      )}
      <ProTable<OrderRow>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status, paiement, q }}
        rowSelection={{ selectedRowKeys: selected.map((o) => o.id), onChange: (_k, rows) => setSelected(rows) }}
        tableAlertRender={false}
        toolBarRender={() => [
          <ExportButton key="csv" path="/api/admin/ops/supply-orders/export.csv" filters={{ status: status || undefined, paiement, q: q || undefined }} selected={selected.map((o) => o.id)} name="commandes" testId="export-orders" />,
          <Input.Search key="q" allowClear placeholder="N°, email, nom, téléphone" onSearch={setQ} style={{ width: 240 }} />,
          <Select key="p" allowClear placeholder="Tous paiements" style={{ width: 170 }} value={paiement} onChange={setPaiement} options={[{ value: 'cod', label: 'À la livraison' }, { value: 'cmi', label: 'Carte (CMI)' }]} />,
          <Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={[...Object.entries(ORDER_STATUS).map(([value, s]) => ({ value, label: s.label })), { value: '', label: 'Toutes' }]} />,
        ]}
        request={async (params) => {
          const r = await api<{ items: OrderRow[]; total: number }>('/api/admin/supply/orders', { query: { status, paiement, q, page: params.current ?? 1 } });
          return { data: r.items, success: true, total: r.total };
        }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        onRow={(o) => ({ onClick: () => setOpen(o.code), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'N°', dataIndex: 'code', width: 130, render: (_, o) => <a>{o.code}</a> },
          { title: 'Client', key: 'c', render: (_, o) => `${o.firstName} ${o.lastName}` },
          { title: 'Ville', dataIndex: 'city', width: 130 },
          { title: 'Total', dataIndex: 'totalCents', width: 140, render: (_, o) => fmtCents(o.totalCents) },
          { title: 'Paiement', dataIndex: 'paymentMethod', width: 170, render: (_, o) => <Space>{o.paymentMethod === 'cod' ? 'Livraison' : 'CMI'}<Tag color={PAYMENT_STATE[o.paymentState]?.color}>{PAYMENT_STATE[o.paymentState]?.label ?? o.paymentState}</Tag></Space> },
          { title: 'Statut', dataIndex: 'status', width: 120, render: (_, o) => <Tag color={ORDER_STATUS[o.status]?.color}>{ORDER_STATUS[o.status]?.label ?? o.status}</Tag> },
          { title: 'Passée le', dataIndex: 'createdAt', width: 150, render: (_, o) => fmtDateTime(o.createdAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={760} title={open ? `Commande ${open}` : ''} destroyOnHidden>
        {open && <OrderPanel code={open} onChanged={() => ref.current?.reload()} />}
      </Drawer>
    </PageContainer>
  );
}
