'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Popconfirm, Space, Tag, Tooltip, Typography } from 'antd';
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

/** Annonces en attente d'une décision, corbeille comprise. Une API sans le filtre rend tout : elles y sont archivées, donc cherchées là. Null : API sans attente. */
async function readHeld(): Promise<ContentListing[] | null> {
  const found: ContentListing[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api<{ items: ContentListing[] }>(LIST, { query: { held: true, limit: PAGE, offset } });
    if (items.some((l) => !l.heldAt)) break;
    found.push(...items);
    if (items.length < PAGE) return found;
  }
  const held: ContentListing[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api<{ items: ContentListing[] }>(LIST, { query: { status: 'archived', limit: PAGE, offset } });
    if (items.length && !items.some((l) => 'heldAt' in l)) return null;
    held.push(...items.filter((l) => l.heldAt));
    if (items.length < PAGE) return held;
  }
}

const readName = (id: string) => api<{ name: string }>(`/api/admin/accounts/organizations/${id}`);

/** Nom de la structure quittée : donné avec l'annonce, sinon lu à part (API d'avant). Null : illisible, ou pas encore lu. */
function useStructure(l: ContentListing): { name: string | null; reading: boolean } {
  const id = l.heldOrganizationId;
  const q = useQuery({ queryKey: ['held-org', id], enabled: !!id && !l.heldOrganizationName, retry: false, staleTime: 300_000, queryFn: () => readName(id!) });
  return { name: l.heldOrganizationName || q.data?.name || null, reading: q.isFetching };
}

function Structure({ l }: { l: ContentListing }) {
  const { name, reading } = useStructure(l);
  return name ?? <Typography.Text type="secondary">{reading ? '…' : l.heldOrganizationId ? 'Nom non lisible avec votre rôle' : 'Structure supprimée'}</Typography.Text>;
}

type To = 'organization' | 'person';
/** Les deux choix. Chaque confirmation nomme l'annonce, la personne et la structure : une erreur de ligne doit se voir. */
function Choice({ l, onDecide }: { l: ContentListing; onDecide: (to: To, structure: string | null) => Promise<unknown> }) {
  const { name: structure } = useStructure(l);
  const person = l.ownerName?.trim();
  // Structure supprimée depuis : il ne reste que la personne
  const deleted = !l.heldOrganizationId;
  const readable = (!!structure || deleted) && !!person && !!l.title?.trim();
  const confirm = (to: To) => (
    <div style={{ maxWidth: 360 }}>
      <ul style={{ margin: '4px 0', paddingInlineStart: 18 }}>
        <li>Annonce : <strong>« {l.title} »</strong></li>
        <li>Personne : <strong>{person}</strong> ({l.ownerEmail})</li>
        <li>Structure : <strong>{deleted ? 'supprimée' : structure}</strong></li>
      </ul>
      {to === 'organization'
        ? <>Les responsables de {structure} verront cette annonce et sauront que {person} en est l’auteur. À choisir seulement si l’annonce est bien celle de la structure.</>
        : <>{person} retrouve l’annonce dans son espace, en son nom. {deleted ? 'La structure qu’elle a quittée n’existe plus.' : `${structure} n’en est pas informée et ne la voit pas.`}</>}{' '}
      <strong>C’est définitif : le choix ne se reprend pas.</strong>
    </div>
  );
  const button = (to: To) => {
    const text = to === 'organization' ? 'À la structure' : 'À la personne';
    if (!readable || (deleted && to === 'organization')) return <Tooltip key={to} title={deleted ? 'Cette structure n’existe plus.' : 'Le titre, le nom de la personne et celui de la structure doivent être lisibles avant de décider.'}><Button size="small" disabled>{text}</Button></Tooltip>;
    const ok = to === 'organization' ? 'Attribuer à la structure' : 'Attribuer à la personne';
    return (
      <Popconfirm key={to} title={`${ok} ?`} description={confirm(to)} okText={ok} cancelText="Annuler" onConfirm={() => onDecide(to, structure)}>
        <Button size="small">{text}</Button>
      </Popconfirm>
    );
  };
  return <Space>{button('organization')}{button('person')}</Space>;
}

/**
 * Annonces à attribuer : leur auteur a quitté la structure sans que l'on sache à qui elles reviennent. Ni lui ni elle ne les voient
 * jusqu'à la décision : révéler une cession à un employeur est irréversible.
 */
export default function ToAttribute() {
  const ref = useRef<ActionType>(null);
  const [old, setOld] = useState(false);
  const qc = useQueryClient();
  const reload = () => ref.current?.reload();
  const decide = useAction(
    async ({ l, to, structure }: { l: ContentListing; to: To; structure: string | null }) => {
      const now = await api<ContentListing>(`${LIST}/${l.id}`);
      if (!now.heldAt) throw new ApiError(409, 'ALREADY_DECIDED', 'Rien n’a été changé : cette annonce a déjà été attribuée. La liste est actualisée.');
      // Nom de la structure tel qu'il a été confirmé : renommée depuis, elle est à relire
      const name = now.heldOrganizationId ? now.heldOrganizationName || (await readName(now.heldOrganizationId)).name : null;
      if (name !== structure || now.heldOrganizationId !== l.heldOrganizationId || now.ownerId !== l.ownerId || now.title !== l.title || now.ownerName !== l.ownerName) throw new ApiError(409, 'CHANGED_SINCE', 'Rien n’a été changé : le titre, la personne ou la structure n’est plus le même. La liste est actualisée : relisez, puis décidez.');
      await api(`${LIST}/${l.id}/attribution`, { body: { to } });
      return to;
    },
    {
      success: (to) => `Annonce attribuée à ${to === 'organization' ? 'la structure' : 'la personne'}. Elle reste retirée du site : son nouveau responsable la remettra en ligne.`,
      onSuccess: reload,
      onError: (e) => {
        if (!(e instanceof ApiError) || e.status !== 409) return;
        reload();
        void qc.invalidateQueries({ queryKey: ['held-org'] });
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
          { title: 'Annonce', dataIndex: 'title', render: (_, l) => <Space orientation="vertical" size={0}><Space><Typography.Text strong>{l.title}</Typography.Text>{l.trashId && <Tag color="error">Corbeille</Tag>}</Space><Typography.Text type="secondary">{[RUBRICS[l.rubric] ?? l.rubric, l.city].filter(Boolean).join(' · ')}</Typography.Text></Space> },
          { title: 'Auteur', dataIndex: 'ownerName', render: (_, l) => <Space orientation="vertical" size={0}><span>{l.ownerName}</span><Typography.Text type="secondary">{l.ownerEmail}</Typography.Text></Space> },
          { title: 'Structure quittée', dataIndex: 'heldOrganizationId', render: (_, l) => <Structure l={l} /> },
          { title: 'En attente depuis', dataIndex: 'heldAt', width: 170, render: (_, l) => fmtDateTime(l.heldAt) },
          {
            title: '',
            valueType: 'option',
            width: 260,
            render: (_, l) => [<Choice key="c" l={l} onDecide={(to, structure) => saved(decide.mutateAsync({ l, to, structure }))} />],
          },
        ]}
      />
    </PageContainer>
  );
}
