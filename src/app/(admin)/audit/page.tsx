'use client';

import { PageContainer } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { Tabs, Typography } from 'antd';
import { api } from '@/lib/api';
import { dayjs, fmtDateTime, fullName } from '@/lib/format';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { pageQuery, pageResult } from '@/lib/table';

type Entry = { id: string; action: string; targetType: string | null; targetId: string | null; meta: Record<string, unknown> | null; ip: string | null; createdAt: string; actor: { id: string | null; firstName: string | null; lastName: string | null; email: string | null } | null };

type JournalEntry = { id: string; action: string; targetType: string | null; targetId: string | null; targetLabel?: string | null; meta: Record<string, unknown> | null; createdAt: string; actorId: string | null; actorName: string };

const TARGETS: Record<string, string> = {
  listing: 'Annonce',
  academy_course: 'Formation',
  academy_session: 'Session',
  cms_page: 'Page ou article',
  pro_profile: 'Fiche Aménagement / Travaux',
  product: 'Produit Équipement',
  supply_product: 'Produit Fournitures',
  campus_event: 'Événement Campus',
  organization: 'Structure',
  user: 'Compte',
  lead: 'Lead',
  content: 'Texte du site (dictionnaire)',
  lab_order: 'Bon de laboratoire',
  routing_rule: 'Règle d’attribution (CRM)',
  media: 'Image ou fichier',
  inspiration: 'Inspiration (Aménagement)',
  session: 'Session de connexion',
  listing_promotion: 'Mise en avant « À la une »',
  supply_category: 'Catégorie Fournitures',
  supply_promo: 'Code promo Fournitures',
  supply_flash_sale: 'Vente flash Fournitures',
  access_request: 'Demande de dossier (cession)',
  project_request: 'Demande de projet (Aménagement / Travaux)',
};

/**
 * Journal de l'équipe (modération) : qui a fait quoi, quand, avec le détail des champs modifiés ;
 * sans adresse IP ni donnée personnelle (masquées par l'API), sans les actions de sécurité (réservées au super admin).
 */
function Journal() {
  return (
    <ProTable<JournalEntry>
      rowKey="id"
      options={{ reload: true, density: false, setting: false }}
      search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
      request={async (params) => {
        const pageSize = params.pageSize ?? 50;
        const range = params.createdAt as [string, string] | undefined;
        const r = await api<{ items: JournalEntry[]; total: number }>('/api/admin/journal', {
          query: {
            action: params.action || undefined,
            targetType: params.targetType || undefined,
            targetId: params.targetId || undefined,
            byStaff: params.byStaff === 'true' ? 'true' : undefined,
            from: range ? dayjs(range[0]).startOf('day').toISOString() : undefined,
            to: range ? dayjs(range[1]).endOf('day').toISOString() : undefined,
            limit: pageSize,
            offset: ((params.current ?? 1) - 1) * pageSize,
          },
        });
        return { data: r.items, total: r.total, success: true };
      }}
      pagination={{ defaultPageSize: 50, showSizeChanger: false, showTotal: (t) => `${t} action(s)` }}
      expandable={{ expandedRowRender: (e) => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(e.meta ?? {}, null, 2)}</pre>, rowExpandable: (e) => !!e.meta && Object.keys(e.meta).length > 0 }}
      columns={[
        { title: 'Date', dataIndex: 'createdAt', valueType: 'dateRange', render: (_, e) => fmtDateTime(e.createdAt), width: 160 },
        { title: 'Action', dataIndex: 'action', fieldProps: { placeholder: 'ex. listing., user.' }, render: (_, e) => <Typography.Text code>{e.action}</Typography.Text> },
        { title: 'Auteur', dataIndex: 'actorName', search: false, width: 180 },
        { title: 'Par l’équipe', dataIndex: 'byStaff', hideInTable: true, valueType: 'select', valueEnum: { true: { text: 'Actions de l’équipe seulement' } } },
        { title: 'Type de cible', dataIndex: 'targetType', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(TARGETS).map(([k, v]) => [k, { text: v }])), render: (_, e) => (e.targetType ? (TARGETS[e.targetType] ?? e.targetType) : '—') },
        {
          title: 'Cible',
          dataIndex: 'targetId',
          ellipsis: true,
          // admin-16 : libellé lisible (texte du message, libellé de la clé) ; identifiant technique en info-bulle et copiable
          render: (_, e) =>
            e.targetLabel ? (
              <Typography.Text title={e.targetId ?? undefined} copyable={{ text: e.targetId ?? '' }}>
                {e.targetLabel}
              </Typography.Text>
            ) : (
              <Typography.Text copyable={e.targetId ? { text: e.targetId } : false}>{e.targetId ?? '—'}</Typography.Text>
            ),
        },
      ]}
    />
  );
}

export default function Audit() {
  const can = useCan();
  return (
    <PageContainer title="Journal d’audit">
      <Tabs
        destroyOnHidden
        items={allowedTabs([
          { key: 'journal', droits: ['can_view_audit'], label: 'Journal de l’équipe', children: <Journal /> },
          { key: 'complet', droits: ['can_manage_users'], label: 'Journal complet (super admin)', children: <FullAudit /> },
        ], can)}
      />
    </PageContainer>
  );
}

/** Journal complet (actions de sécurité, IP) : super admin. */
function FullAudit() {
  return (
    <>
      <ProTable<Entry>
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
        request={async (params) => {
          const p = pageQuery(params);
          const range = params.createdAt as [string, string] | undefined;
          const items = (
            await api<{ items: Entry[] }>('/api/admin/audit', {
              query: { action: params.action, targetType: params.targetType, targetId: params.targetId, from: range ? dayjs(range[0]).startOf('day').toISOString() : undefined, to: range ? dayjs(range[1]).endOf('day').toISOString() : undefined, limit: p.limit, offset: p.offset },
            })
          ).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        expandable={{ expandedRowRender: (e) => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(e.meta ?? {}, null, 2)}</pre>, rowExpandable: (e) => !!e.meta && Object.keys(e.meta).length > 0 }}
        columns={[
          { title: 'Date', dataIndex: 'createdAt', valueType: 'dateRange', render: (_, e) => fmtDateTime(e.createdAt), width: 160 },
          { title: 'Action', dataIndex: 'action', fieldProps: { placeholder: 'ex. listing., auth.login' }, render: (_, e) => <Typography.Text code>{e.action}</Typography.Text> },
          { title: 'Auteur', dataIndex: 'actor', search: false, render: (_, e) => (e.actor?.id ? `${fullName(e.actor)} (${e.actor.email})` : 'Système') },
          { title: 'Type de cible', dataIndex: 'targetType', render: (_, e) => (e.targetType ? (TARGETS[e.targetType] ?? e.targetType) : '—') },
          { title: 'Cible', dataIndex: 'targetId', ellipsis: true, copyable: true },
          { title: 'IP', dataIndex: 'ip', search: false, width: 140 },
        ]}
      />
    </>
  );
}
