'use client';

import { ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Form, Tag } from 'antd';
import { MediaInput } from '@/components/cms/media-input';
import { QueryState } from '@/components/query-state';
import { api, ApiError } from '@/lib/api';
import { apiWithVersion } from '@/lib/api-version';
import { NOTHING, refuseUnseen, stillThere, useWholeEdit } from '@/lib/changes';
import { ProFormDateTimeRangePicker } from '@/components/date-time';
import { dayjs, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';
import { ModalForm } from '@/components/keep-draft';

type Campaign = {
  id: string;
  advertiserName: string;
  organizationId: string | null;
  placement: string;
  title: string;
  text: string | null;
  imageKey: string | null;
  href: string;
  rubric: string | null;
  startsAt: string;
  endsAt: string;
  priority: number;
  active: boolean;
  updatedAt?: string;
  impressions?: number;
  clicks?: number;
};
type FormValues = Omit<Campaign, 'id' | 'startsAt' | 'endsAt'> & { period: [string, string] };

const LABELS = { advertiserName: 'Annonceur', placement: 'Emplacement', rubric: 'Rubrique', title: 'Titre', text: 'Texte', href: 'Lien', imageKey: 'Visuel', startsAt: 'Début', endsAt: 'Fin', priority: 'Priorité', active: 'Active' };
/** Secondes entières : le champ de date n'a pas les millisecondes, qui passeraient pour un changement. */
const iso = (d: string) => dayjs(d).millisecond(0).toISOString();
/** Champs de la fenêtre ; la structure de l'annonceur n'y est pas, elle n'est donc jamais envoyée. */
const fields = (c: Omit<Campaign, 'id' | 'organizationId'>) => ({ advertiserName: c.advertiserName, placement: c.placement, rubric: c.rubric || null, title: c.title, text: c.text || null, href: c.href, imageKey: c.imageKey || null, startsAt: iso(c.startsAt), endsAt: iso(c.endsAt), priority: c.priority, active: c.active });

function CampaignForm({ initial, placements, trigger }: { initial?: Campaign; placements: Record<string, string>; trigger: React.ReactElement }) {
  const qc = useQueryClient();
  const edit = useWholeEdit(initial && fields(initial), LABELS, () => void qc.invalidateQueries({ queryKey: ['ads'] }));
  const save = useAction(
    async (v: FormValues) => {
      const { period, ...rest } = v;
      const after = fields({ ...rest, startsAt: period[0], endsAt: period[1] });
      if (!initial) return api('/api/admin/ads', { body: { ...after, organizationId: null } });
      let now = after;
      let version: string | undefined;
      const diff = await edit.merge(after, async () => {
        const c = stillThere((await api<{ items: Campaign[] }>('/api/admin/ads')).items, initial.id);
        version = c.updatedAt;
        return (now = fields(c));
      });
      // Mise en diffusion : jamais avec un texte ou un visuel qu'un collègue vient de changer
      if (diff?.changes.active) refuseUnseen(fields(initial), now, LABELS);
      return diff && apiWithVersion(`/api/admin/ads/${initial.id}`, { method: 'PATCH', body: diff.changes }, { updatedAt: version });
    },
    { success: (r) => (r === null ? NOTHING : 'Campagne enregistrée'), invalidate: [['ads']], onError: (e) => { edit.onError(e); if (e instanceof ApiError && e.code === 'CAMPAIGN_CHANGED') void qc.invalidateQueries({ queryKey: ['ads'] }); } },
  );
  return (
    <ModalForm<FormValues>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.title} »` : 'Nouvelle campagne'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
      width={640}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, period: [initial.startsAt, initial.endsAt] } : { priority: 0, active: true }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="advertiserName" label="Annonceur" rules={[{ required: true, min: 2, max: 120 }]} />
      <ProFormSelect name="placement" label="Emplacement" rules={[{ required: true }]} options={Object.entries(placements).map(([value, label]) => ({ value, label }))} />
      <ProFormSelect name="rubric" label="Rubrique (facultatif)" allowClear options={Object.entries(RUBRICS).map(([value, label]) => ({ value, label }))} />
      <ProFormText name="title" label="Titre" rules={[{ required: true, min: 2, max: 120 }]} />
      <ProFormTextArea name="text" label="Texte" fieldProps={{ maxLength: 300, showCount: true }} />
      <ProFormText name="href" label="Lien (https://)" rules={[{ required: true, pattern: /^https:\/\//, message: 'Lien https:// obligatoire.' }]} />
      <Form.Item name="imageKey" label="Visuel">
        <MediaInput />
      </Form.Item>
      <ProFormDateTimeRangePicker name="period" label="Période de diffusion" rules={[{ required: true, message: 'Choisissez les dates.' }]} />
      <ProFormDigit name="priority" label="Priorité (0 à 100)" min={0} max={100} rules={[{ required: true, message: 'Indiquez une priorité.' }]} />
      <ProFormSwitch name="active" label="Active" />
    </ModalForm>
  );
}

/** Campagnes publicitaires (gérées uniquement par l'équipe Wisal). */
export default function Ads() {
  const q = useQuery({ queryKey: ['ads'], queryFn: () => api<{ placements: Record<string, string>; items: Campaign[] }>('/api/admin/ads') });
  const placements = q.data?.placements ?? {};
  // Horodatage de la dernière réponse : rendu stable entre deux rafraîchissements
  const now = q.dataUpdatedAt;
  return (
    <PageContainer title="Publicités">
      <QueryState isPending={q.isPending} error={q.error}>
        <ProTable<Campaign>
          rowKey="id"
          search={false}
          options={false}
          dataSource={q.data?.items ?? []}
          pagination={{ pageSize: 20 }}
          toolBarRender={() => [<CampaignForm key="n" placements={placements} trigger={<Button type="primary">Nouvelle campagne</Button>} />]}
          columns={[
            { title: 'Campagne', dataIndex: 'title' },
            { title: 'Annonceur', dataIndex: 'advertiserName' },
            { title: 'Emplacement', dataIndex: 'placement', render: (_, c) => placements[c.placement] ?? c.placement },
            { title: 'Période', dataIndex: 'startsAt', render: (_, c) => `${fmtDateTime(c.startsAt)} → ${fmtDateTime(c.endsAt)}` },
            {
              title: 'État',
              dataIndex: 'active',
              render: (_, c) => {
                const live = c.active && new Date(c.startsAt).getTime() <= now && new Date(c.endsAt).getTime() > now;
                return live ? <Tag color="success">En diffusion</Tag> : c.active ? <Tag color="processing">{new Date(c.endsAt).getTime() <= now ? 'Terminée' : 'Programmée'}</Tag> : <Tag>Inactive</Tag>;
              },
            },
            { title: 'Affichages', dataIndex: 'impressions', render: (_, c) => c.impressions ?? '—' },
            { title: 'Clics', dataIndex: 'clicks', render: (_, c) => c.clicks ?? '—' },
            { title: '', valueType: 'option', render: (_, c) => [<CampaignForm key="e" initial={c} placements={placements} trigger={<a>Modifier</a>} />] },
          ]}
        />
      </QueryState>
    </PageContainer>
  );
}
