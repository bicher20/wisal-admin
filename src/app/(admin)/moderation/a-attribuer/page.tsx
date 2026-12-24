'use client';

import { PageContainer, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Popconfirm, Space, Typography } from 'antd';
import { useRef, useState } from 'react';
import type { ContentListing } from '@/components/content/listing-editor';
import { NOT_YET } from '@/components/crm/consents';
import { ProTable } from '@/components/pro-table';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';

const LIST = '/api/admin/content/listings';
const PAGE = 200;

/** Annonces en attente d'une décision. L'API n'a pas de filtre : elles sont archivées, donc cherchées là. Null : API sans attente. */
async function readHeld(): Promise<ContentListing[] | null> {
  const held: ContentListing[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api<{ items: ContentListing[] }>(LIST, { query: { status: 'archived', limit: PAGE, offset } });
    if (items.length && !items.some((l) => 'heldAt' in l)) return null;
    held.push(...items.filter((l) => l.heldAt));
    if (items.length < PAGE) return held;
  }
}

function Structure({ id }: { id: string | null | undefined }) {
  const q = useQuery({ queryKey: ['held-org', id], enabled: !!id, retry: false, staleTime: 300_000, queryFn: () => api<{ name: string }>(`/api/admin/accounts/organizations/${id}`) });
  if (!id) return '—';
  return q.data?.name ?? <Typography.Text type="secondary">{q.error ? 'Nom non lisible avec votre rôle' : '…'}</Typography.Text>;
}

/**
 * Annonces à attribuer : leur auteur a quitté la structure sans que l'on sache à qui elles reviennent. Ni lui ni elle ne les voient
 * jusqu'à la décision : révéler une cession à un employeur est irréversible.
 */
export default function ToAttribute() {
  const ref = useRef<ActionType>(null);
  const [old, setOld] = useState(false);
  const reload = () => ref.current?.reload();
  const decide = useAction(
    async ({ l, to }: { l: ContentListing; to: 'organization' | 'person' }) => {
      const now = await api<ContentListing>(`${LIST}/${l.id}`);
      if (!now.heldAt) throw new ApiError(409, 'ALREADY_DECIDED', 'Rien n’a été changé : cette annonce a déjà été attribuée. La liste est actualisée.');
      if (now.heldOrganizationId !== l.heldOrganizationId || now.ownerId !== l.ownerId) throw new ApiError(409, 'CHANGED_SINCE', 'Rien n’a été changé : la personne ou la structure n’est plus la même. La liste est actualisée : relisez, puis décidez.');
      await api(`${LIST}/${l.id}/attribution`, { body: { to } });
      return to;
    },
    {
      success: (to) => `Annonce attribuée à ${to === 'organization' ? 'la structure' : 'la personne'}. Elle reste retirée du site : son nouveau responsable la remettra en ligne.`,
      onSuccess: reload,
      onError: (e) => {
        if (e instanceof ApiError && e.status === 409) reload();
      },
    },
  );
  return (
    <PageContainer title="Annonces à attribuer" content="L’auteur a quitté la structure, et rien ne dit à qui revient l’annonce. Elle est retirée du site, et personne d’autre que l’équipe ne la voit jusqu’à votre décision.">
      {old && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Annonces à attribuer" description={NOT_YET} />}
      <ProTable<ContentListing>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        request={async () => {
          const items = await readHeld();
          setOld(items === null);
          return { data: items ?? [], success: true };
        }}
        columns={[
          { title: 'Annonce', dataIndex: 'title', render: (_, l) => <Space orientation="vertical" size={0}><Typography.Text strong>{l.title}</Typography.Text><Typography.Text type="secondary">{[RUBRICS[l.rubric] ?? l.rubric, l.city].filter(Boolean).join(' · ')}</Typography.Text></Space> },
          { title: 'Auteur', dataIndex: 'ownerName', render: (_, l) => <Space orientation="vertical" size={0}><span>{l.ownerName}</span><Typography.Text type="secondary">{l.ownerEmail}</Typography.Text></Space> },
          { title: 'Structure quittée', dataIndex: 'heldOrganizationId', render: (_, l) => <Structure id={l.heldOrganizationId} /> },
          { title: 'En attente depuis', dataIndex: 'heldAt', width: 170, render: (_, l) => fmtDateTime(l.heldAt) },
          {
            title: '',
            valueType: 'option',
            width: 260,
            render: (_, l) => [
              <Popconfirm key="o" title="Attribuer cette annonce à la structure ?" description="Ses responsables verront l’annonce et son auteur : elle ne pourra plus lui être cachée. À choisir seulement si l’annonce est bien la sienne." okText="Attribuer à la structure" cancelText="Annuler" onConfirm={() => saved(decide.mutateAsync({ l, to: 'organization' }))}>
                <Button size="small" disabled={!l.heldOrganizationId}>À la structure</Button>
              </Popconfirm>,
              <Popconfirm key="p" title="Attribuer cette annonce à la personne ?" description="Elle la retrouve dans son espace, en son nom. La structure n’en est pas informée." okText="Attribuer à la personne" cancelText="Annuler" onConfirm={() => saved(decide.mutateAsync({ l, to: 'person' }))}>
                <Button size="small">À la personne</Button>
              </Popconfirm>,
            ],
          },
        ]}
      />
    </PageContainer>
  );
}
