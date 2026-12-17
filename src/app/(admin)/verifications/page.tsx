'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { App, Button, Input, Segmented, Space, Tabs, Tag } from 'antd';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ORG_TYPES } from '@/lib/labels';

type Status = 'pending' | 'approved' | 'rejected';
const STATUS: Record<Status, string> = { pending: 'À traiter', approved: 'Validées', rejected: 'Refusées' };
type Practitioner = { id: string; firstName: string; lastName: string; email: string; phone: string; professionalNumber: string | null; createdAt: string };
type Org = { id: string; type: string; name: string; city: string | null; verificationStatus: Status; rejectionReason: string | null; createdAt: string };

/** Bouton « Refuser » avec motif obligatoire, envoyé à l'intéressé. */
function RejectButton({ onReject }: { onReject: (reason: string) => Promise<unknown> }) {
  const { modal } = App.useApp();
  return (
    <Button
      size="small"
      danger
      onClick={() => {
        let reason = '';
        modal.confirm({
          title: 'Motif du refus',
          content: <Input.TextArea rows={3} maxLength={500} onChange={(e) => (reason = e.target.value)} placeholder="Expliquez ce qui manque (envoyé à l’intéressé)" />,
          okText: 'Refuser',
          cancelText: 'Annuler',
          okButtonProps: { danger: true },
          onOk: async () => {
            if (reason.trim().length < 3) throw new Error('Motif trop court');
            await onReject(reason.trim());
          },
        });
      }}
    >
      Refuser
    </Button>
  );
}

function Practitioners() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<Status>('pending');
  const decide = useAction((v: { id: string; decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/verifications/${v.id}`, { body: { decision: v.decision, reason: v.reason } }), {
    success: 'Décision enregistrée',
    invalidate: [['overview']],
    onSuccess: () => ref.current?.reload(),
  });
  return (
    <ProTable<Practitioner>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      headerTitle="Badge « Praticien vérifié » (numéro d’inscription à l’Ordre)"
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as Status)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />]}
      request={async () => ({ data: (await api<{ items: Practitioner[] }>('/api/admin/verifications', { query: { status } })).items, success: true })}
      columns={[
        { title: 'Praticien', dataIndex: 'lastName', render: (_, p) => `${p.firstName} ${p.lastName}` },
        { title: 'N° d’inscription', dataIndex: 'professionalNumber', copyable: true },
        { title: 'Email', dataIndex: 'email' },
        { title: 'Téléphone', dataIndex: 'phone' },
        { title: 'Inscrit le', dataIndex: 'createdAt', render: (_, p) => fmtDateTime(p.createdAt) },
        {
          title: '',
          valueType: 'option',
          render: (_, p) =>
            status === 'pending'
              ? [
                  <Space key="a">
                    <Button size="small" type="primary" onClick={() => decide.mutate({ id: p.id, decision: 'approve' })}>
                      Valider
                    </Button>
                    <RejectButton onReject={(reason) => decide.mutateAsync({ id: p.id, decision: 'reject', reason })} />
                  </Space>,
                ]
              : [],
        },
      ]}
    />
  );
}

function Organizations() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<Status>('pending');
  const decide = useAction((v: { id: string; decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/organizations/${v.id}/decision`, { body: { decision: v.decision, reason: v.reason } }), {
    success: 'Décision enregistrée',
    invalidate: [['overview']],
    onSuccess: () => ref.current?.reload(),
  });
  return (
    <ProTable<Org>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      headerTitle="Cabinets, agences, fournisseurs, laboratoires…"
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as Status)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />]}
      request={async (params) => {
        const pageSize = params.pageSize ?? 25;
        const offset = ((params.current ?? 1) - 1) * pageSize;
        const items = (await api<{ items: Org[] }>('/api/admin/organizations', { query: { status, limit: pageSize, offset } })).items;
        return { data: items, success: true, total: offset + items.length + (items.length === pageSize ? 1 : 0) };
      }}
      pagination={{ pageSize: 25, showSizeChanger: false }}
      columns={[
        { title: 'Nom', dataIndex: 'name' },
        { title: 'Type', dataIndex: 'type', render: (_, o) => <Tag>{ORG_TYPES[o.type] ?? o.type}</Tag> },
        { title: 'Ville', dataIndex: 'city' },
        { title: 'Créée le', dataIndex: 'createdAt', render: (_, o) => fmtDateTime(o.createdAt) },
        ...(status === 'rejected' ? [{ title: 'Motif', dataIndex: 'rejectionReason' as const }] : []),
        {
          title: '',
          valueType: 'option',
          render: (_, o) =>
            status === 'pending'
              ? [
                  <Space key="a">
                    <Button size="small" type="primary" onClick={() => decide.mutate({ id: o.id, decision: 'approve' })}>
                      Valider
                    </Button>
                    <RejectButton onReject={(reason) => decide.mutateAsync({ id: o.id, decision: 'reject', reason })} />
                  </Space>,
                ]
              : [],
        },
      ]}
    />
  );
}

function Content() {
  const tab = useSearchParams().get('onglet') === 'organisations' ? 'orgs' : 'pros';
  return (
    <Tabs
      defaultActiveKey={tab}
      items={[
        { key: 'pros', label: 'Praticiens', children: <Practitioners /> },
        { key: 'orgs', label: 'Structures', children: <Organizations /> },
      ]}
    />
  );
}

export default function Page() {
  return (
    <PageContainer title="Vérifications">
      <Suspense>
        <Content />
      </Suspense>
    </PageContainer>
  );
}
