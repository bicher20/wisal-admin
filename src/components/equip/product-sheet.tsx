'use client';

import { Descriptions, Space, Typography } from 'antd';
import { ReviewPhotos, type ReviewPhoto } from '@/components/review-photos';
import { fmtMad } from '@/lib/format';
import { CONDITIONS, PRICE_MODES, SERVICES } from '@/lib/labels';
import type { AdminProduct } from './product-form';

export type Detail = Pick<AdminProduct, 'name' | 'brand' | 'model' | 'condition' | 'priceMode' | 'price'> & { description: string | null; specs: Record<string, string> | null; warrantyMonths: number | null; services?: string[]; breadcrumb?: { slug: string; name: string }[]; photos: ReviewPhoto[]; /** Toutes les images avec leur origine : pour l'équipe. */ photoItems?: ReviewPhoto[]; updatedAt?: string };

/** Fiche lue par l'équipe : toutes les images, pas seulement celles montrées sur le site. */
export const withAllImages = (d: Detail): Detail => ({ ...d, photos: d.photoItems ?? d.photos });
/** Tout ce que le site publie d'un produit (API : `getProduct`), montré ici. Les produits proches ne dépendent pas du vendeur. */
export const LABELS = { breadcrumb: 'Catégorie', name: 'Nom', brand: 'Marque', model: 'Modèle', condition: 'État', priceMode: 'Mode de prix', price: 'Prix', description: 'Description', specs: 'Caractéristiques', warrantyMonths: 'Garantie', services: 'Services', photos: 'Photos' };

/** Produit ou revente, comme le site l'affichera ; `d` absent : seulement ce que la liste donne. */
export function ProductSheet({ p, d, of, fresh, onImages }: { p: AdminProduct; d?: Detail; of: string; fresh?: Set<string>; /** Origine d'une image corrigée : la fiche se relit. */ onImages: () => void }) {
  const x = d ?? p;
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Descriptions
        bordered
        size="small"
        column={1}
        items={[
          { key: 'n', label: 'Matériel', children: [x.name, x.brand, x.model].filter(Boolean).join(' · ') },
          ...(d ? [{ key: 'c', label: 'Catégorie', children: d.breadcrumb?.map((c) => c.name).join(' › ') || '—' }] : []),
          { key: 'v', label: 'Vendeur', children: p.sellerType === 'wisal' ? 'Wisal' : (p.sellerName ?? 'Praticien') },
          { key: 'e', label: 'État', children: CONDITIONS[x.condition] ?? x.condition },
          { key: 'p', label: 'Prix', children: x.priceMode === 'quote' ? PRICE_MODES.quote : `${x.priceMode === 'from' ? 'dès ' : ''}${fmtMad(x.price)}` },
          ...(d?.warrantyMonths ? [{ key: 'g', label: 'Garantie', children: `${d.warrantyMonths} mois` }] : []),
          ...(d?.services?.length ? [{ key: 'z', label: 'Services', children: d.services.map((s) => SERVICES[s] ?? s).join(', ') }] : []),
          ...Object.entries(d?.specs ?? {}).map(([k, value]) => ({ key: `s-${k}`, label: k, children: value })),
        ]}
      />
      {d && (
        <>
          <div>
            <Typography.Title level={5}>Description</Typography.Title>
            <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{d.description || 'Aucune description.'}</Typography.Paragraph>
          </div>
          <ReviewPhotos photos={d.photos} of={of} fresh={fresh} origin={{ type: 'product', onChange: onImages }} />
        </>
      )}
    </Space>
  );
}
