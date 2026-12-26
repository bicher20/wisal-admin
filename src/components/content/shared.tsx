'use client';

import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { App, Button, Descriptions, Empty, Input, Space, Spin, Tag, Timeline, Typography } from 'antd';
import { Select } from '@/components/select';
import { useEffect, useState } from 'react';
import { api, ApiError, apiResponse, errorMessage } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';

/** Téléchargement d'un export CSV de l'API (cookies de session, nom de fichier donné par l'API). */
export function useCsvDownload() {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const download = async (path: string, query: Record<string, unknown>, fallbackName: string) => {
    setLoading(true);
    try {
      const res = await apiResponse(path, { query });
      if (!res.ok) throw new ApiError(res.status, 'EXPORT', res.status === 403 ? 'Accès refusé.' : 'Export impossible.');
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      void message.success('Export téléchargé');
    } catch (e) {
      void message.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };
  return { download, loading };
}

export type Owner = { id: string; email: string; name: string; accountType: string; status: string; organizations: { id: string; name: string; type: string; role: string }[] };

/** Recherche d'un compte (client) au nom duquel créer un contenu. */
export function OwnerSelect({ id, value, onChange, onOwner, initial }: { /** Donné par le formulaire : relie le libellé au champ. */ id?: string; value?: string; onChange?: (v: string) => void; onOwner?: (o: Owner | null) => void; /** Compte déjà choisi à l'ouverture. */ initial?: Owner | null }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const res = useQuery({ queryKey: ['content-owners', debounced], enabled: debounced.length >= 2, queryFn: () => api<{ items: Owner[] }>('/api/admin/content/owners', { query: { q: debounced } }) });
  const found = res.data?.items ?? [];
  const items = initial && !found.some((o) => o.id === initial.id) ? [initial, ...found] : found;
  return (
    <Select
      id={id}
      showSearch={{ filterOption: false, onSearch: setQ }}
      value={value}
      placeholder="Nom ou email du compte (2 lettres au moins)"
      notFoundContent={res.isFetching ? <Spin size="small" /> : debounced.length < 2 ? 'Tapez un nom ou un email' : 'Aucun compte'}
      options={items.map((o) => ({ value: o.id, label: `${o.name} · ${o.email}${o.organizations[0] ? ` · ${o.organizations[0].name}` : ''}` }))}
      onChange={(v: string) => {
        onChange?.(v);
        onOwner?.(items.find((o) => o.id === v) ?? null);
      }}
      data-testid="owner-select"
    />
  );
}

type HistoryItem = { id: string; action: string; createdAt: string; actorName: string | null; meta: { byStaff?: boolean; before?: Record<string, unknown>; after?: Record<string, unknown>; reason?: string } | null };

const ACTION_LABELS: Record<string, string> = {
  created_by_staff: 'Créé par l’équipe',
  course_created_by_staff: 'Créée par l’équipe',
  updated_by_staff: 'Modifié par l’équipe',
  course_updated_by_staff: 'Modifiée par l’équipe',
  publish_by_staff: 'Publié par l’équipe',
  unpublish_by_staff: 'Retiré du site',
  request_changes_by_staff: 'Correction demandée',
  archive_by_staff: 'Archivé',
  trashed: 'Mis à la corbeille',
  restored: 'Restauré',
  photos_added_by_staff: 'Photos ajoutées',
  photo_deleted_by_staff: 'Photo supprimée',
  photos_reordered_by_staff: 'Photos réordonnées',
  updated: 'Modifié par l’annonceur',
  submitted: 'Envoyé en modération',
  approved: 'Approuvé',
  rejected: 'Refusé',
  archived: 'Archivé par l’annonceur',
  renewed: 'Prolongé',
  auto_published: 'Publié automatiquement',
  profile_saved: 'Fiche enregistrée',
  photo_added: 'Photo ajoutée',
  photo_deleted: 'Photo supprimée',
  invited_by_staff: 'Invitation envoyée',
  disabled: 'Compte désactivé',
  enabled: 'Compte réactivé',
  deleted: 'Données effacées (anonymisation)',
  profile_updated: 'Profil modifié par le client',
  member_set_by_staff: 'Membre ajouté ou rôle modifié',
  member_removed_by_staff: 'Membre retiré',
  product_trashed: 'Mis à la corbeille',
  product_restored: 'Restauré',
  event_trashed: 'Mis à la corbeille',
  event_restored: 'Restauré',
  event_created: 'Créé',
  event_updated: 'Modifié',
  resale_created_by_staff: 'Revente créée par l’équipe',
  resale_submitted_by_staff: 'Envoyée en vérification',
  suspend_by_staff: 'Suspendue',
  approve: 'Approuvée',
  reject: 'Refusée',
  suspend: 'Suspendue',
};
const labelOf = (action: string) => {
  const key = action.split('.').slice(1).join('.').replace(/^course_(?!created|updated)/, '');
  return ACTION_LABELS[key] ?? ACTION_LABELS[action.split('.').slice(1).join('.')] ?? action;
};
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Historique d'un contenu (journal d'audit) avec le détail avant/après des champs modifiés. */
export function History({ targetType, targetId, path }: { targetType: string; targetId: string; path?: string }) {
  const res = useQuery({ queryKey: ['content-history', targetType, targetId], queryFn: () => api<{ items: HistoryItem[] }>(path ?? '/api/admin/content/history', { query: path ? {} : { targetType, targetId } }) });
  if (res.isPending) return <Spin />;
  if (res.isError) return <Typography.Text type="danger">{errorMessage(res.error)}</Typography.Text>;
  if (!res.data.items.length) return <Empty description="Aucune action enregistrée" />;
  return (
    <Timeline
      data-testid="history"
      items={res.data.items.map((h) => ({
        key: h.id,
        content: (
          <Space orientation="vertical" size={2} style={{ width: '100%' }}>
            <Typography.Text strong>{labelOf(h.action)}</Typography.Text>
            <Typography.Text type="secondary">
              {fmtDateTime(h.createdAt)} · {h.actorName ?? 'Système'}
              {h.meta?.byStaff ? ' (équipe)' : ''}
            </Typography.Text>
            {h.meta?.reason && <Typography.Text>Motif : {h.meta.reason}</Typography.Text>}
            {h.meta?.after && Object.keys(h.meta.after).length > 0 && (
              <Descriptions
                size="small"
                column={1}
                bordered
                items={Object.keys(h.meta.after).map((k) => ({ key: k, label: k, children: <span>{show(h.meta?.before?.[k])} → <strong>{show(h.meta?.after?.[k])}</strong></span> }))}
              />
            )}
          </Space>
        ),
      }))}
    />
  );
}

/**
 * Durée de la corbeille réglée dans Paramètres (#66, réglage `trash.retentionDays`, 30 jours par défaut), lue par l'API :
 * aucun « 30 jours » écrit en dur dans les textes. Pendant le chargement : formulation sans nombre.
 */
export function useTrashDays(): number | undefined {
  const res = useQuery({ queryKey: ['trash-retention'], queryFn: () => api<{ days: number }>('/api/admin/content/trash/retention'), staleTime: 5 * 60_000 });
  return res.data?.days;
}

/** « 30 jours » (valeur réglée) ou « la durée réglée » tant qu'elle n'est pas connue. */
export const trashDuration = (days: number | undefined) => (days ? `${days} jours` : 'la durée réglée');

/** Confirmation avant mise à la corbeille : motif facultatif et rappel de la durée de la corbeille. */
export function useTrashConfirm() {
  const { modal } = App.useApp();
  const days = useTrashDays();
  return (title: string, impact: string | null, onOk: (reason?: string) => Promise<unknown>) => {
    let reason = '';
    modal.confirm({
      title: `Mettre « ${title} » à la corbeille ?`,
      content: (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text>Le contenu est retiré du site immédiatement. Il reste restaurable pendant {trashDuration(days)} depuis la Corbeille, puis il est supprimé définitivement.</Typography.Text>
          {impact && <Typography.Text type="secondary">{impact}</Typography.Text>}
          <Input.TextArea rows={2} maxLength={500} placeholder="Motif (facultatif, visible dans la corbeille et l’historique)" onChange={(e) => (reason = e.target.value)} />
        </Space>
      ),
      okText: 'Mettre à la corbeille',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: () => onOk(reason.trim().length >= 3 ? reason.trim() : undefined),
    });
  };
}

export function TrashTag({ purgeAfter }: { purgeAfter?: string | null }) {
  return <Tag color="error">Corbeille{purgeAfter ? ` · suppression le ${fmtDateTime(purgeAfter).slice(0, 10)}` : ''}</Tag>;
}

export function SelectedBar({ count, children, onClear }: { count: number; children: React.ReactNode; onClear: () => void }) {
  if (!count) return null;
  return (
    <Space wrap style={{ marginBottom: 12 }} data-testid="bulk-bar">
      <Typography.Text strong>{count} sélectionné(s)</Typography.Text>
      {children}
      <Button size="small" type="link" onClick={onClear}>
        Désélectionner
      </Button>
    </Space>
  );
}

type Bulk = { /** Contrôle fait juste avant l'envoi : un refus arrête tout. */ check?: () => Promise<void>; title: string; content?: React.ReactNode; okText: string; danger?: boolean; path: string; body: () => object; onDone: () => void };
type BulkResult = { done: number; failed: number; results: { ok: boolean; error?: string }[] };

/**
 * Action groupée confirmée (Shopify, WordPress) : appel unique à l'API, bilan « traités / refusés » avec la première raison.
 */
export function useBulk() {
  const { modal, message } = App.useApp();
  const run = useAction(async (o: Bulk) => {
    await o.check?.();
    return api<BulkResult>(o.path, { body: o.body() });
  }, {
    onSuccess: (r, o) => {
      if (r.failed) void message.warning(`${r.done} traité(s), ${r.failed} refusé(s) : ${r.results.find((x) => !x.ok)?.error ?? ''}`);
      else void message.success(`${r.done} élément(s) traité(s)`);
      o.onDone();
    },
  });
  return (o: Bulk) =>
    modal.confirm({
      title: o.title,
      content: o.content,
      okText: o.okText,
      cancelText: 'Annuler',
      okButtonProps: { danger: o.danger },
      onOk: () => saved(run.mutateAsync(o)),
    });
}

/** Export CSV : lignes cochées si une sélection existe, sinon tous les résultats des filtres affichés. */
export function ExportButton({ path, filters, selected, name, testId = 'export-csv' }: { path: string; filters: Record<string, unknown>; selected?: string[]; name: string; testId?: string }) {
  const csv = useCsvDownload();
  const n = selected?.length ?? 0;
  return (
    <Button loading={csv.loading} onClick={() => void csv.download(path, n ? { ids: selected!.join(',') } : filters, `${name}.csv`)} data-testid={testId}>
      {n ? `Exporter la sélection (${n})` : 'Exporter (CSV)'}
    </Button>
  );
}

/** Compteurs et suivi : ils bougent sans que le contenu publié change. */
const COUNTERS = new Set(['viewsCount', 'contactsCount', 'impact', 'forwards', 'seatsTaken', 'members', 'registrations', 'upcomingSessions']);
const published = (x: unknown) => JSON.stringify(x, (k, v: unknown) => (COUNTERS.has(k) ? undefined : v));

/**
 * « Publier » porte sur ce qui est à l'écran : la fiche est relue juste avant. Si elle a changé, rien ne part et la nouvelle version
 * s'affiche (la saisie en cours est gardée par le formulaire).
 */
export function useSeenBeforePublish<T extends object>(key: QueryKey, shown: T, path: string) {
  const qc = useQueryClient();
  return async () => {
    const now = await api<T>(path);
    if (published(now) === published(shown)) return;
    qc.setQueryData(key, now);
    throw new ApiError(409, 'CHANGED_SINCE', 'Rien n’a été publié : cette fiche a changé depuis son affichage. La nouvelle version est maintenant à l’écran : relisez-la, puis publiez.');
  };
}

type SeenRow = { id: string; updatedAt: string; title?: string; organizationName?: string | null };
/** Publication groupée : chaque fiche cochée est relue ; une seule changée depuis l'affichage de la liste arrête tout. */
export async function rowsSeen(rows: SeenRow[], path: string): Promise<void> {
  const changed: string[] = [];
  for (let i = 0; i < rows.length; i += 5) {
    const now = await Promise.all(rows.slice(i, i + 5).map((r) => api<SeenRow>(`${path}/${r.id}`)));
    now.forEach((n, j) => {
      const r = rows[i + j]!;
      if (n.updatedAt !== r.updatedAt) changed.push(r.title ?? r.organizationName ?? r.id);
    });
  }
  if (changed.length) throw new ApiError(409, 'CHANGED_SINCE', `Rien n’a été publié : ${changed.map((t) => `« ${t} »`).join(', ')} ${changed.length > 1 ? 'ont' : 'a'} changé depuis l’affichage de la liste. Actualisez-la et relisez avant de publier.`);
}
