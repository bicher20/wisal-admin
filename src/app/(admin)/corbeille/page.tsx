'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { App, Input, Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { trashDuration, useTrashDays } from '@/components/content/shared';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';
import { useCan } from '@/lib/session';

type TrashItem = { id: string; targetType: string; targetId: string; rubric: string; title: string; previousStatus: string; reason: string | null; deletedAt: string; purgeAfter: string; deletedBy: string | null };
const TYPES: Record<string, string> = { listing: 'Annonce', academy_course: 'Formation', cms_page: 'Page ou article', pro_profile: 'Fiche Aménagement / Travaux', product: 'Produit Équipement', supply_product: 'Produit Fournitures', campus_event: 'Événement Campus' };
const PAGE_TYPES: Record<string, string> = { article: 'Actualités', guide: 'Guide', page: 'Page', city: 'Page ville', faq: 'FAQ', design: 'Aménagement', build: 'Travaux', 'design+build': 'Aménagement et travaux', campus: 'Campus', equip: 'Équipement', supply: 'Fournitures' };

/** Corbeille commune : contenus supprimés par l'équipe, restaurables pendant la durée réglée (Paramètres → Stockage, 30 jours par défaut) ; suppression définitive par un super admin. */
export default function Corbeille() {
  const { modal } = App.useApp();
  const trashDays = useTrashDays();
  const ref = useRef<ActionType>(null);
  const [type, setType] = useState<string | undefined>();
  const [q, setQ] = useState('');
  const can = useCan();
  const reload = () => ref.current?.reload();
  const restore = useAction((t: TrashItem) => api(`/api/admin/content/trash/${t.id}/restore`, { body: {} }).then(() => t), { success: (t) => `« ${t.title} » restauré`, onSuccess: reload });
  const erase = useAction((t: TrashItem) => api(`/api/admin/content/trash/${t.id}`, { method: 'DELETE' }), { success: 'Supprimé définitivement', onSuccess: reload });
  const purge = (t: TrashItem) =>
    modal.confirm({
      title: `Supprimer définitivement « ${t.title} » ?`,
      content: 'Action irréversible : le contenu, ses photos et ses éléments rattachés (candidatures, sessions, favoris…) sont effacés. Réservé aux super admins ; un contenu lié à un paiement est conservé.',
      okText: 'Supprimer définitivement',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: () => saved(erase.mutateAsync(t)),
    });
  return (
    <PageContainer title="Corbeille" content={<Typography.Text type="secondary">Les contenus supprimés restent ici pendant {trashDuration(trashDays)}, retirés du site, puis sont effacés automatiquement (durée réglable dans Paramètres → Stockage).</Typography.Text>}>
      <ProTable<TrashItem>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ type, q }}
        toolBarRender={() => [
          <Input.Search key="q" allowClear placeholder="Titre" style={{ width: 220 }} onSearch={(v) => setQ(v.trim())} />,
          <Select key="t" allowClear aria-label="Type" placeholder="Tous les types" style={{ width: 180 }} value={type} onChange={setType} options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />,
        ]}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: TrashItem[]; total: number }>('/api/admin/content/trash', { query: { type, q: q || undefined, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showTotal: (t) => `${t} élément(s)` }}
        columns={[
          { title: 'Titre', dataIndex: 'title', ellipsis: true },
          { title: 'Type', dataIndex: 'targetType', width: 200, render: (_, t) => <Space>{TYPES[t.targetType] ?? t.targetType}<Tag>{RUBRICS[t.rubric] ?? PAGE_TYPES[t.rubric] ?? t.rubric}</Tag></Space> },
          { title: 'Supprimé', dataIndex: 'deletedAt', width: 200, render: (_, t) => `${fmtDateTime(t.deletedAt)}${t.deletedBy ? ` · ${t.deletedBy}` : ''}` },
          { title: 'Motif', dataIndex: 'reason', ellipsis: true, render: (_, t) => t.reason ?? '—' },
          { title: 'Effacement', dataIndex: 'purgeAfter', width: 120, render: (_, t) => fmtDate(t.purgeAfter) },
          {
            title: '',
            valueType: 'option',
            width: 220,
            render: (_, t) => [
              <a key="r" onClick={() => restore.mutate(t)} data-testid={`trash-restore-${t.targetId}`}>
                Restaurer
              </a>,
              can('can_purge_content') && <a key="p" style={{ color: 'var(--ant-color-error)' }} onClick={() => purge(t)} data-testid={`trash-purge-${t.targetId}`}>
                Supprimer définitivement
              </a>,
            ],
          },
        ]}
      />
    </PageContainer>
  );
}
