'use client';

import { useQuery } from '@tanstack/react-query';
import { Button, Space, Typography } from 'antd';
import { useState } from 'react';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { MediaPicker, type MediaKind, type MediaItem } from './media-library';

/**
 * Champ image ou vidéo du CMS : choix dans la médiathèque (réutilisation) ou envoi d'un nouveau fichier.
 * Valeur = clé « cms/… » ; texte alternatif et point focal se règlent une fois dans la médiathèque et suivent partout.
 */
export function MediaInput({ value, onChange, kind = 'image' }: { value?: string | null; onChange?: (key: string | null) => void; kind?: MediaKind }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<MediaItem | null>(null);
  // Nom et texte alternatif du média choisi (recherche par clé dans la médiathèque)
  const info = useQuery({
    queryKey: ['mediatheque-key', value],
    enabled: Boolean(value) && picked?.key !== value,
    queryFn: async () => (await api<{ items: MediaItem[] }>('/api/admin/mediatheque', { query: { key: value ?? undefined } })).items[0] ?? null,
  });
  const m = picked?.key === value ? picked : info.data;
  const preview = value ? (kind === 'video' ? `${env.NEXT_PUBLIC_MEDIA_URL}/${value}-poster.webp` : `${env.NEXT_PUBLIC_MEDIA_URL}/${value}-sm.webp`) : undefined;
  return (
    <Space align="start">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le stockage des médias
        <img src={m ? (m.small ?? m.poster) : preview} alt="" width={120} height={80} style={{ objectFit: 'cover', objectPosition: m ? `${m.focalX}% ${m.focalY}%` : undefined, borderRadius: 8, border: '1px solid #e2e8f0' }} />
      )}
      <Space orientation="vertical" size={4}>
        <Button onClick={() => setOpen(true)}>{value ? (kind === 'image' ? 'Changer d’image' : 'Changer de vidéo') : kind === 'image' ? 'Choisir une image' : 'Choisir une vidéo'}</Button>
        {value && m && !m.alt && kind === 'image' && <Typography.Text type="warning" style={{ fontSize: 12 }}>Texte alternatif à compléter dans la médiathèque</Typography.Text>}
        {value && (
          <Button size="small" type="link" style={{ padding: 0 }} onClick={() => onChange?.(null)}>
            Retirer
          </Button>
        )}
      </Space>
      <MediaPicker
        open={open}
        kind={kind}
        onClose={() => setOpen(false)}
        onPick={(item) => {
          setPicked(item);
          onChange?.(item.key);
          setOpen(false);
        }}
      />
    </Space>
  );
}
