'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Input, Segmented, Space, Steps, Tabs, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';

type Org = { id: string; name: string; type: string; city: string | null; verificationStatus: string; rejectionReason: string | null; createdAt: string };
type DirectoryLab = { id: string; slug: string; name: string; city: string | null; verified: boolean };
type OrderDetail = {
  order: { id: string; reference: string; patientRef: string; workTypeLabel: string; teeth: string[]; materialLabel: string | null; shadeSystem: string | null; shade: string | null; dueDate: string | null; status: string; statusLabel?: string; cancelReason: string | null; createdAt: string };
  lab: { name: string; city: string | null } | null;
  dentist: { name: string } | null;
  events: { status: string; note: string | null; createdAt: string }[];
  files?: { id: string }[];
};

const STEPS: Record<string, string> = { sent: 'Envoyé', received: 'Reçu', in_production: 'En fabrication', try_in: 'Essayage', shipped: 'Expédié', delivered: 'Livré', cancelled: 'Annulé' };
const STATUS = { pending: 'À vérifier', approved: 'Vérifiés', rejected: 'Refusés' } as const;

/** File de vérification des laboratoires (structures de type « lab ») : badge « Vérifié » et droit de recevoir des bons. */
function Verification() {
  const { modal } = App.useApp();
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<keyof typeof STATUS>('pending');
  const decide = useAction((v: { id: string; decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/organizations/${v.id}/decision`, { body: { decision: v.decision, reason: v.reason } }), {
    success: 'Décision enregistrée',
    invalidate: [['overview']],
    onSuccess: () => ref.current?.reload(),
  });
  const reject = (o: Org) => {
    let reason = '';
    modal.confirm({
      title: `Refuser « ${o.name} » ?`,
      content: <Input.TextArea rows={3} maxLength={500} placeholder="Motif (envoyé au laboratoire)" onChange={(e) => (reason = e.target.value)} />,
      okText: 'Refuser',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: () => (reason.trim().length < 3 ? Promise.reject(new Error('Motif requis')) : decide.mutateAsync({ id: o.id, decision: 'reject', reason: reason.trim() })),
    });
  };
  return (
    <ProTable<Org>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      headerTitle="Laboratoires inscrits"
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as keyof typeof STATUS)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />]}
      request={async () => {
        // L'API ne filtre pas encore par type de structure : on lit les 100 dernières et on garde les laboratoires.
        const items = (await api<{ items: Org[] }>('/api/admin/organizations', { query: { status, limit: 100, offset: 0 } })).items;
        return { data: items.filter((o) => o.type === 'lab'), success: true };
      }}
      pagination={{ pageSize: 25, showSizeChanger: false }}
      columns={[
        { title: 'Laboratoire', dataIndex: 'name' },
        { title: 'Ville', dataIndex: 'city', width: 160 },
        { title: 'Inscrit le', dataIndex: 'createdAt', width: 160, render: (_, o) => fmtDateTime(o.createdAt) },
        ...(status === 'rejected' ? [{ title: 'Motif', dataIndex: 'rejectionReason' as const }] : []),
        {
          title: '',
          valueType: 'option',
          width: 200,
          render: (_, o) =>
            status === 'pending'
              ? [
                  <Space key="a">
                    <Button size="small" type="primary" onClick={() => decide.mutate({ id: o.id, decision: 'approve' })}>
                      Vérifier
                    </Button>
                    <Button size="small" danger onClick={() => reject(o)}>
                      Refuser
                    </Button>
                  </Space>,
                ]
              : [],
        },
      ]}
    />
  );
}

function Directory() {
  return (
    <ProTable<DirectoryLab>
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      headerTitle="Annuaire public (vérifiés en tête)"
      request={async (params) => {
        const r = await api<{ items: DirectoryLab[]; total?: number }>('/api/lab/labs', { query: { page: params.current ?? 1 } });
        return { data: r.items, success: true, total: r.total ?? r.items.length };
      }}
      pagination={{ pageSize: 24, showSizeChanger: false }}
      columns={[
        { title: 'Laboratoire', dataIndex: 'name', render: (_, l) => <a href={`${env.NEXT_PUBLIC_SITE_URL}/lab/${l.slug}`} target="_blank" rel="noreferrer">{l.name}</a> },
        { title: 'Ville', dataIndex: 'city', width: 160 },
        { title: 'Badge', dataIndex: 'verified', width: 120, render: (_, l) => (l.verified ? <Tag color="success">Vérifié</Tag> : <Tag>Non vérifié</Tag>) },
      ]}
    />
  );
}

/**
 * Consultation d'un bon de travail en lecture seule (droit « équipe » de l'API) : jamais de nom de patient,
 * seulement la référence interne du cabinet. Les messages entre cabinet et laboratoire ne sont pas visibles.
 */
function OrderLookup() {
  const [id, setId] = useState('');
  const [query, setQuery] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['lab-order', query], enabled: !!query, retry: false, queryFn: () => api<OrderDetail>(`/api/lab/orders/${query}`) });
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        title="Consultation en lecture seule"
        description="L’API n’expose pas encore de liste des bons pour l’équipe. Saisissez l’identifiant d’un bon (fourni par le cabinet ou le laboratoire, ou lu dans le journal d’audit) pour le consulter. Aucune donnée patient au-delà de la référence pseudonyme."
      />
      <Space.Compact style={{ maxWidth: 520 }}>
        <Input placeholder="Identifiant du bon (UUID)" value={id} onChange={(e) => setId(e.target.value.trim())} onPressEnter={() => setQuery(id || null)} />
        <Button type="primary" disabled={!/^[0-9a-f-]{36}$/i.test(id)} onClick={() => setQuery(id)}>
          Consulter
        </Button>
      </Space.Compact>
      {query && (
        <QueryState isPending={q.isPending} error={q.error}>
          {q.data && (
            <Space orientation="vertical" size="large" style={{ width: '100%' }}>
              <Descriptions
                bordered
                size="small"
                column={2}
                items={[
                  { key: 'r', label: 'Bon', children: <Typography.Text code>{q.data.order.reference}</Typography.Text> },
                  { key: 'p', label: 'Référence patient (cabinet)', children: q.data.order.patientRef },
                  { key: 'w', label: 'Travail', children: q.data.order.workTypeLabel },
                  { key: 't', label: 'Dents (FDI)', children: q.data.order.teeth.join(', ') || '—' },
                  { key: 'm', label: 'Matériau', children: q.data.order.materialLabel ?? '—' },
                  { key: 's', label: 'Teinte', children: [q.data.order.shadeSystem, q.data.order.shade].filter(Boolean).join(' ') || '—' },
                  { key: 'd', label: 'Échéance', children: fmtDate(q.data.order.dueDate) },
                  { key: 'st', label: 'Étape', children: <Tag>{q.data.order.statusLabel ?? STEPS[q.data.order.status] ?? q.data.order.status}</Tag> },
                  { key: 'l', label: 'Laboratoire', children: q.data.lab ? [q.data.lab.name, q.data.lab.city].filter(Boolean).join(', ') : '—' },
                  { key: 'dn', label: 'Praticien', children: q.data.dentist?.name ?? '—' },
                  ...(q.data.order.cancelReason ? [{ key: 'c', label: 'Motif d’annulation', children: q.data.order.cancelReason }] : []),
                ]}
              />
              {q.data.events.length > 0 && (
                <Steps
                  orientation="vertical"
                  size="small"
                  current={q.data.events.length - 1}
                  items={q.data.events.map((e) => ({ title: STEPS[e.status] ?? e.status, description: [fmtDateTime(e.createdAt), e.note].filter(Boolean).join(' — ') }))}
                />
              )}
              <Typography.Text type="secondary">{(q.data.files ?? []).length} fichier(s) joint(s) — téléchargement réservé au cabinet et au laboratoire.</Typography.Text>
            </Space>
          )}
        </QueryState>
      )}
    </Space>
  );
}

/** Wisal Lab : vérification des laboratoires, annuaire, consultation des bons de travail. */
export default function LabAdmin() {
  return (
    <PageContainer title="Wisal Lab">
      <Tabs
        destroyOnHidden
        items={[
          { key: 'verif', label: 'Vérification', children: <Verification /> },
          { key: 'annuaire', label: 'Annuaire', children: <Directory /> },
          { key: 'bons', label: 'Bons de travail', children: <OrderLookup /> },
        ]}
      />
    </PageContainer>
  );
}
