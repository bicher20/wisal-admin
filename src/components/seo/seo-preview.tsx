'use client';

import { Card, Space, Tag, Typography } from 'antd';
import { env, mediaPreview } from '@/lib/env';

/** Longueurs conseillées : Google coupe le titre vers 60 caractères et la description vers 155-160. */
export const SEO_LIMITS = { title: { ideal: 60, max: 70 }, description: { min: 70, ideal: 160, max: 170 } } as const;

export function lengthStatus(kind: 'title' | 'description', text: string): { color: string; label: string } {
  const n = text.trim().length;
  if (kind === 'title') {
    if (n === 0) return { color: 'default', label: 'Titre de la page utilisé' };
    if (n <= SEO_LIMITS.title.ideal) return { color: 'success', label: `${n} car. : bonne longueur` };
    return { color: 'warning', label: `${n} car. : risque d’être coupé (≤ 60 conseillé)` };
  }
  if (n === 0) return { color: 'error', label: 'Aucune description : Google en choisira une' };
  if (n < SEO_LIMITS.description.min) return { color: 'warning', label: `${n} car. : trop courte (70 à 160 conseillé)` };
  if (n <= SEO_LIMITS.description.ideal) return { color: 'success', label: `${n} car. : bonne longueur` };
  return { color: 'warning', label: `${n} car. : sera coupée (≤ 160 conseillé)` };
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

type Props = { title: string; description: string; path: string; image?: string | null; noindex?: boolean };

/** Aperçu du résultat Google et de la carte de partage (WhatsApp, Facebook, LinkedIn, X). */
export function SeoPreview({ title, description, path, image, noindex }: Props) {
  const url = `${env.NEXT_PUBLIC_SITE_URL.replace(/^https?:\/\//, '')}${path}`.replace(/\/$/, '');
  const fullTitle = `${title || 'Titre de la page'} | Wisal.ma`;
  const img = image ? (image.startsWith('http') ? image : mediaPreview(image)) : undefined;
  const t = lengthStatus('title', title);
  const d = lengthStatus('description', description);
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Space wrap size={4}>
        <Tag color={t.color}>Titre : {t.label}</Tag>
        <Tag color={d.color}>Description : {d.label}</Tag>
        {noindex && <Tag color="error">Non indexée : absente de Google et du plan du site</Tag>}
      </Space>
      <div aria-label="Aperçu Google" style={{ fontFamily: 'arial, sans-serif', padding: 12, border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff', opacity: noindex ? 0.5 : 1 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Aperçu Google</Typography.Text>
        <div style={{ fontSize: 12, color: '#202124', marginTop: 4 }}>{cut(url, 70)}</div>
        <div style={{ fontSize: 18, color: '#1a0dab', lineHeight: 1.3 }}>{cut(fullTitle, 62)}</div>
        <div style={{ fontSize: 13, color: '#4d5156', lineHeight: 1.5 }}>{cut(description || 'Ajoutez une description de 70 à 160 caractères qui donne la réponse dès la première phrase.', 160)}</div>
      </div>
      <Card size="small" title="Aperçu de partage" styles={{ body: { padding: 0 } }}>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" style={{ width: '100%', aspectRatio: '1.91 / 1', objectFit: 'cover', display: 'block' }} />
        ) : (
          <div style={{ aspectRatio: '1.91 / 1', display: 'grid', placeItems: 'center', background: '#f1f5f9', color: '#64748b', fontSize: 12 }}>Image de partage du site (par défaut)</div>
        )}
        <div style={{ padding: 10 }}>
          <div style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>wisal.ma</div>
          <div style={{ fontWeight: 600 }}>{cut(title || 'Titre de la page', 70)}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{cut(description, 110)}</div>
        </div>
      </Card>
    </Space>
  );
}
