'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Alert, Button, Popconfirm, Segmented, Space, Tabs, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useRef, useState } from 'react';
import { ContentListings } from '@/components/content/content-listings';
import { api } from '@/lib/api';
import { fmtDateTime, fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ACCESS_REQUEST_STATUS, ACCOUNT_TYPES, LISTING_STATUS } from '@/lib/labels';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { pageQuery, pageResult } from '@/lib/table';
import type { ModListing } from '@/lib/types';

type AccessRequest = {
  id: string;
  listingId: string;
  listingTitle: string;
  status: keyof typeof ACCESS_REQUEST_STATUS;
  /** Accès ouvert puis fermé : peut être rouvert. Absent d'une API qui ne sait ni fermer ni rouvrir un accès. */
  reopenable?: boolean;
  message: string | null;
  ndaVersion: string | null;
  ndaAcceptedAt: string | null;
  createdAt: string;
  buyer: { id: string; firstName: string; lastName: string; accountType: string };
};

type Decision = 'prequalify' | 'decline' | 'revoke' | 'reopen';
/** Message d'après ce que l'API a fait, pas d'après le bouton : seul le cédant rouvre un accès qu'il a fermé lui-même. */
const done = (decision: Decision, status?: string): string => {
  if (decision === 'revoke') return 'Accès fermé : le repreneur est prévenu';
  if (decision === 'reopen') {
    if (status === 'approved') return 'Accès rouvert : le repreneur est prévenu';
    return status === 'prequalified' ? 'Le cédant a été prévenu : lui seul peut redonner son accord' : 'Demande mise à jour';
  }
  return status === 'prequalified' ? 'Pré-qualifiée : le cédant est prévenu' : 'Demande refusée';
};

function Requests() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<AccessRequest['status']>('requested');
  const review = useAction((v: { id: string; decision: Decision }) => api<{ status?: string } | null>(`/api/admin/transfer/access-requests/${v.id}`, { body: { decision: v.decision } }).then((r) => done(v.decision, r?.status)), {
    success: (text) => text,
    invalidate: [['overview']],
    onSuccess: () => ref.current?.reload(),
    // Demande déjà traitée par quelqu'un d'autre : le message de l'API s'affiche et la liste se remet à jour
    onError: () => void ref.current?.reload(),
  });
  return (
    <ProTable<AccessRequest>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      headerTitle={<Typography.Text type="secondary">Parcours : demande et accord de confidentialité → pré-qualification Wisal → accord du cédant → accès à la data room.</Typography.Text>}
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as typeof status)} options={Object.entries(ACCESS_REQUEST_STATUS).map(([value, v]) => ({ value, label: v.label }))} />]}
      request={async () => ({ data: (await api<{ items: AccessRequest[] }>('/api/admin/transfer/access-requests', { query: { status } })).items, success: true })}
      pagination={{ pageSize: 20 }}
      expandable={{ expandedRowRender: (r) => <Typography.Paragraph style={{ whiteSpace: 'pre-line', margin: 0 }}>{r.message || 'Pas de message.'}</Typography.Paragraph> }}
      columns={[
        { title: 'Repreneur', dataIndex: 'buyer', render: (_, r) => `${r.buyer.firstName} ${r.buyer.lastName}` },
        { title: 'Profil', dataIndex: 'accountType', render: (_, r) => ACCOUNT_TYPES[r.buyer.accountType] ?? r.buyer.accountType },
        { title: 'Dossier', dataIndex: 'listingTitle', ellipsis: true },
        { title: 'Confidentialité', dataIndex: 'ndaAcceptedAt', render: (_, r) => (r.ndaAcceptedAt ? <Tag color="success">Signé ({r.ndaVersion})</Tag> : <Tag>Non signé</Tag>) },
        { title: 'Statut', dataIndex: 'status', render: (_, r) => (r.reopenable ? <Tag color="warning">Accès fermé</Tag> : <Tag color={ACCESS_REQUEST_STATUS[r.status]?.color}>{ACCESS_REQUEST_STATUS[r.status]?.label}</Tag>) },
        { title: 'Reçue le', dataIndex: 'createdAt', render: (_, r) => fmtDateTime(r.createdAt) },
        {
          title: '',
          valueType: 'option',
          width: 230,
          render: (_, r) =>
            r.status === 'requested'
              ? [
                  <Space key="a">
                    <Button size="small" type="primary" onClick={() => review.mutate({ id: r.id, decision: 'prequalify' })}>
                      Pré-qualifier
                    </Button>
                    <Popconfirm title="Refuser l’accès à ce dossier ?" okText="Refuser" cancelText="Annuler" onConfirm={() => review.mutateAsync({ id: r.id, decision: 'decline' })}>
                      <Button size="small" danger>
                        Refuser
                      </Button>
                    </Popconfirm>
                  </Space>,
                ]
              : r.status === 'approved' && r.reopenable !== undefined
                ? [
                    <Popconfirm key="c" title="Fermer l’accès de ce repreneur ?" description="Il ne pourra plus lire les pièces du dossier. Vous pourrez rouvrir l’accès." okText="Fermer l’accès" cancelText="Annuler" onConfirm={() => review.mutateAsync({ id: r.id, decision: 'revoke' })}>
                      <Button size="small" danger>
                        Fermer l’accès
                      </Button>
                    </Popconfirm>,
                  ]
                : r.reopenable
                  ? [
                      <Popconfirm key="o" title="Rouvrir l’accès de ce repreneur ?" description="Si le cédant l’a fermé lui-même, il devra redonner son accord ; sinon le repreneur pourra de nouveau lire les pièces." okText="Rouvrir l’accès" cancelText="Annuler" onConfirm={() => review.mutateAsync({ id: r.id, decision: 'reopen' })}>
                        <Button size="small">Rouvrir l’accès</Button>
                      </Popconfirm>,
                    ]
                  : [],
        },
      ]}
    />
  );
}

function Dossiers() {
  const [status, setStatus] = useState<string>('published');
  return (
    <ProTable<ModListing>
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ status }}
      toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={['pending_review', 'published', 'rejected', 'archived'].map((s) => ({ value: s, label: LISTING_STATUS[s]!.label }))} />]}
      request={async (params) => {
        const p = pageQuery(params);
        const items = (await api<{ items: ModListing[] }>('/api/admin/moderation/listings', { query: { status, rubric: 'transfer', limit: p.limit, offset: p.offset } })).items;
        return pageResult(items, p.current, p.pageSize);
      }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      columns={[
        { title: 'Dossier', dataIndex: 'title', ellipsis: true },
        { title: 'Ville', dataIndex: 'city' },
        { title: 'Prix demandé', dataIndex: 'price', render: (_, l) => fmtMad(l.price) },
        { title: 'Mise à jour', dataIndex: 'updatedAt', render: (_, l) => fmtDateTime(l.updatedAt) },
        { title: '', valueType: 'option', render: (_, l) => [<Link key="m" href={`/moderation/annonces?id=${l.id}`}>{l.status === 'pending_review' ? 'Modérer' : 'Ouvrir'}</Link>] },
      ]}
    />
  );
}

function Sections() {
  const can = useCan();
  const params = useSearchParams();
  const router = useRouter();
  const [lead, setLead] = useState(() => params.get('demande') ?? undefined);
  // Création ouverte : l'adresse est nettoyée, pour ne pas la rouvrir au retour, au rechargement ou en changeant d'onglet
  const opened = useCallback(() => {
    setLead(undefined);
    router.replace('/transfer');
  }, [router]);
  return (
      <Tabs
        destroyOnHidden
        items={allowedTabs([
          { key: 'annonces', droits: ['can_manage_content'], label: 'Annonces', children: <ContentListings rubric="transfer" leadId={lead} onLeadOpened={opened} /> },
          { key: 'req', droits: ['can_manage_leads'], label: 'Demandes d’accès aux dossiers', children: <Requests /> },
          { key: 'dossiers', droits: ['can_moderate'], label: 'Dossiers de cession', children: <Dossiers /> },
          {
            key: 'dataroom',
            label: 'Data rooms',
            children: (
              <Alert
                type="info"
                showIcon
                title="Les pièces des data rooms sont déposées par les cédants"
                description="L’équipe valide l’accès des repreneurs (onglet Demandes). La consultation des pièces par l’équipe depuis l’administration nécessite une route d’API dédiée, prévue dans une prochaine version."
              />
            ),
          },
        ], can)}
      />
  );
}

export default function TransferAdmin() {
  return (
    <PageContainer title="Cession de cabinets">
      <Suspense>
        <Sections />
      </Suspense>
    </PageContainer>
  );
}
