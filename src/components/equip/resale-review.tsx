'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Descriptions, Input, Skeleton, Space, Typography } from 'antd';
import { useState } from 'react';
import { ChangedNotice, ReviewPhotos, type ReviewPhoto } from '@/components/review-photos';
import { api, ApiError, apiWithNewFields, errorMessage } from '@/lib/api';
import { differences } from '@/lib/changes';
import { fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CONDITIONS, PRICE_MODES, SERVICES } from '@/lib/labels';
import { useCan } from '@/lib/session';
import type { AdminProduct } from './product-form';

type Detail = Pick<AdminProduct, 'name' | 'brand' | 'model' | 'condition' | 'priceMode' | 'price'> & { description: string | null; specs: Record<string, string> | null; warrantyMonths: number | null; services?: string[]; breadcrumb?: { slug: string; name: string }[]; photos: ReviewPhoto[]; updatedAt?: string };
/** Tout ce que le site publie d'un produit (API : `getProduct`), montré ici. Les produits proches ne dépendent pas du vendeur. */
const LABELS = { breadcrumb: 'Catégorie', name: 'Nom', brand: 'Marque', model: 'Modèle', condition: 'État', priceMode: 'Mode de prix', price: 'Prix', description: 'Description', specs: 'Caractéristiques', warrantyMonths: 'Garantie', services: 'Services', photos: 'Photos' };

/**
 * Vérification d'une revente : tout ce que le site affichera est montré avant la décision. L'API ne donne pas encore ce détail à
 * une personne qui modère sans gérer le catalogue : l'écran le dit, et ne laisse pas publier ce qui n'a pas été vu.
 */
export function ResaleReview({ p, onDone }: { p: AdminProduct; onDone: () => void }) {
  const qc = useQueryClient();
  const key = ['equip-resale', p.slug];
  const read = () => api<Detail>(`/api/equip/products/${p.slug}`);
  const q = useQuery({ queryKey: key, staleTime: 0, retry: false, refetchOnWindowFocus: false, queryFn: read });
  const [reason, setReason] = useState('');
  const [changed, setChanged] = useState<string[]>([]);
  /** Photos du premier affichage : les suivantes portent « Nouvelle ». */
  const [first, setFirst] = useState<Set<string> | null>(null);
  if (q.data && !first) setFirst(new Set(q.data.photos.map((ph) => ph.id)));
  const d = q.data;
  const missing = !d && q.error instanceof ApiError && [403, 404].includes(q.error.status);
  // Qui gère le catalogue voit toutes les reventes : pour cette personne, « introuvable » veut bien dire introuvable
  const catalog = useCan()('can_manage_catalog');
  const show = (now: Detail) => {
    const labels = differences(d ?? {}, now, LABELS);
    setChanged(labels.length ? labels : ['une information non affichée ici']);
    qc.setQueryData(key, now);
  };
  const verify = useAction(
    async (v: { decision: 'approve' | 'reject'; reason?: string }) => {
      if (v.decision === 'approve') {
        const now = await read();
        if (!d || differences(d, now, LABELS).length) throw new ApiError(409, 'RESALE_CHANGED', 'Revente modifiée depuis son affichage.', now);
      }
      const path = `/api/admin/equip/resales/${p.id}/verify`;
      return d?.updatedAt ? apiWithNewFields<{ status: string }>(path, { body: { ...v, updatedAt: d.updatedAt } }, ['updatedAt']) : api<{ status: string }>(path, { body: v });
    },
    {
      success: (r) => (r.status === 'published' ? 'Revente vérifiée et publiée' : 'Revente refusée'),
      invalidate: [['overview']],
      onSuccess: onDone,
      onError: (e) => {
        if (!(e instanceof ApiError) || e.code !== 'RESALE_CHANGED') return false;
        if (e.details) show(e.details as Detail);
        else void read().then(show, () => void q.refetch());
        return true;
      },
    },
  );
  const x = d ?? p;
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <ChangedNotice labels={changed} />
      <Descriptions
        bordered
        size="small"
        column={1}
        items={[
          { key: 'n', label: 'Matériel', children: [x.name, x.brand, x.model].filter(Boolean).join(' · ') },
          ...(d ? [{ key: 'c', label: 'Catégorie', children: d.breadcrumb?.map((c) => c.name).join(' › ') || '—' }] : []),
          { key: 'v', label: 'Vendeur', children: p.sellerName ?? 'Praticien' },
          { key: 'e', label: 'État', children: CONDITIONS[x.condition] ?? x.condition },
          { key: 'p', label: 'Prix', children: x.priceMode === 'quote' ? PRICE_MODES.quote : fmtMad(x.price) },
          ...(d?.warrantyMonths ? [{ key: 'g', label: 'Garantie', children: `${d.warrantyMonths} mois` }] : []),
          ...(d?.services?.length ? [{ key: 'z', label: 'Services', children: d.services.map((x) => SERVICES[x] ?? x).join(', ') }] : []),
          ...Object.entries(d?.specs ?? {}).map(([k, value]) => ({ key: `s-${k}`, label: k, children: value })),
        ]}
      />
      {d ? (
        <>
          <div>
            <Typography.Title level={5}>Description</Typography.Title>
            <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{d.description || 'Aucune description.'}</Typography.Paragraph>
          </div>
          <ReviewPhotos photos={d.photos} of="de la revente" fresh={new Set(d.photos.filter((ph) => first && !first.has(ph.id)).map((ph) => ph.id))} />
        </>
      ) : missing && catalog ? (
        <Alert type="warning" showIcon title="Revente introuvable" description="Elle a été supprimée ou retirée entre-temps. Fermez cette fiche et actualisez la liste." />
      ) : missing ? (
        <Alert type="warning" showIcon title="Description, caractéristiques et photos introuvables" description="Cette revente a peut-être été retirée par son vendeur, ou alors votre rôle ne permet pas encore d’en voir le détail. Actualisez la liste : si elle y est toujours, une personne qui gère aussi le catalogue peut la vérifier en entier et la publier. Vous pouvez la refuser." />
      ) : q.error ? (
        <Alert type="error" showIcon title="Fiche non chargée" description={errorMessage(q.error)} action={<Button size="small" onClick={() => void q.refetch()}>Réessayer</Button>} />
      ) : (
        <Skeleton active />
      )}
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Button type="primary" block disabled={!d} title={d ? undefined : 'La description et les photos doivent être affichées avant de publier'} loading={verify.isPending} onClick={() => verify.mutate({ decision: 'approve' })}>
          Vérifier et publier
        </Button>
        <Input.TextArea rows={3} maxLength={500} showCount placeholder="Motif du refus (envoyé au praticien, 3 caractères au moins)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button danger disabled={reason.trim().length < 3} loading={verify.isPending} onClick={() => verify.mutate({ decision: 'reject', reason: reason.trim() })}>
          Refuser
        </Button>
      </Space>
    </Space>
  );
}
