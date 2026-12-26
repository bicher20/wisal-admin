'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Segmented, Tabs, Tag } from 'antd';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { DecisionButtons, pendingOrganizations, useIdentityDecision, VerifiedBefore } from '@/components/identity-decision';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { ORG_TYPES } from '@/lib/labels';

type Status = 'pending' | 'approved' | 'rejected';
const STATUS: Record<Status, string> = { pending: 'À traiter', approved: 'Validées', rejected: 'Refusées' };
type Practitioner = { id: string; firstName: string; lastName: string; email: string; phone: string; professionalNumber: string | null; city?: string | null; createdAt: string; updatedAt?: string; /** Identité vérifiée avant un changement ; null pour une première demande. */ previous?: Record<string, string | null> | null };
type Org = { id: string; type: string; name: string; city: string | null; verificationStatus: Status; rejectionReason: string | null; createdAt: string; updatedAt?: string; previous?: Record<string, string | null> | null };

const PRACTITIONER = { firstName: 'Prénom', lastName: 'Nom', professionalNumber: 'N° d’inscription', city: 'Ville d’exercice' };
const ORG = { name: 'Nom', type: 'Type', city: 'Ville' };

function Practitioners() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<Status>('pending');
  const read = (which: Status) => api<{ items: Practitioner[] }>('/api/admin/verifications', { query: { status: which } }).then((r) => r.items);
  const identity = useIdentityDecision<Practitioner>({
    read: () => read('pending'),
    path: (id) => `/api/admin/verifications/${id}`,
    labels: PRACTITIONER,
    name: (p) => `${p.firstName} ${p.lastName}`,
    reload: () => void ref.current?.reload(),
  });
  return (
    <>
      {identity.notice}
    <ProTable<Practitioner>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      headerTitle="Badge « Praticien vérifié » (numéro d’inscription à l’Ordre)"
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as Status)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />]}
      request={async () => ({ data: await read(status), success: true })}
      columns={[
        { title: 'Praticien', dataIndex: 'lastName', render: (_, p) => <>{`${p.firstName} ${p.lastName}`}<VerifiedBefore row={p} previous={p.previous} labels={PRACTITIONER} /></> },
        { title: 'N° d’inscription', dataIndex: 'professionalNumber', copyable: true },
        { title: 'Ville d’exercice', dataIndex: 'city' },
        { title: 'Email', dataIndex: 'email' },
        { title: 'Téléphone', dataIndex: 'phone' },
        { title: 'Inscrit le', dataIndex: 'createdAt', render: (_, p) => fmtDateTime(p.createdAt) },
        {
          title: '',
          valueType: 'option',
          render: (_, p) => (status === 'pending' ? [<DecisionButtons key="a" row={p} on={identity} />] : []),
        },
      ]}
    />
    </>
  );
}

function Organizations() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<Status>('pending');
  const identity = useIdentityDecision<Org>({
    read: (id) => pendingOrganizations<Org>(id),
    path: (id) => `/api/admin/organizations/${id}/decision`,
    labels: ORG,
    show: { type: ORG_TYPES },
    name: (o) => o.name,
    reload: () => void ref.current?.reload(),
  });
  return (
    <>
      {identity.notice}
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
        { title: 'Nom', dataIndex: 'name', render: (_, o) => <>{o.name}<VerifiedBefore row={o} previous={o.previous} labels={ORG} show={{ type: ORG_TYPES }} /></> },
        { title: 'Type', dataIndex: 'type', render: (_, o) => <Tag>{ORG_TYPES[o.type] ?? o.type}</Tag> },
        { title: 'Ville', dataIndex: 'city' },
        { title: 'Créée le', dataIndex: 'createdAt', render: (_, o) => fmtDateTime(o.createdAt) },
        ...(status === 'rejected' ? [{ title: 'Motif', dataIndex: 'rejectionReason' as const }] : []),
        {
          title: '',
          valueType: 'option',
          render: (_, o) => (status === 'pending' ? [<DecisionButtons key="a" row={o} on={identity} />] : []),
        },
      ]}
    />
    </>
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
