'use client';

import { UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Empty, Input, Modal, Pagination, Segmented, Space, Spin, Tag, Typography, Upload } from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';

export type MediaKind = 'image' | 'video';
export type MediaItem = {
  id: string;
  key: string;
  kind: MediaKind;
  title: string;
  alt: string;
  focalX: number;
  focalY: number;
  width: number | null;
  height: number | null;
  bytes: number;
  durationS: number | null;
  version: number;
  usages: number;
  createdAt: string;
  large?: string;
  small?: string;
  video?: string;
  poster?: string;
  /** Sous-titres WebVTT d'une vidéo (adresse versionnée), absents si aucun fichier n'a été envoyé */
  captions?: string;
  /** « ia » : illustration générée dans le Studio visuel. */
  origine?: string | null;
};

export const ACCEPT: Record<MediaKind, string> = { image: 'image/jpeg,image/png,image/webp,image/avif', video: 'video/mp4,video/quicktime,video/webm' };
export const thumbOf = (m: Pick<MediaItem, 'small' | 'poster'>) => m.small ?? m.poster;
export const fmtBytes = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

/** Envoi d'un fichier à la médiathèque (image réencodée en WebP, vidéo compressée en MP4). */
export async function uploadToLibrary(file: File, meta: { title?: string; alt?: string } = {}): Promise<MediaItem> {
  const fd = new FormData();
  fd.append('file', file);
  if (meta.title) fd.append('title', meta.title);
  if (meta.alt) fd.append('alt', meta.alt);
  return api<MediaItem>('/api/admin/mediatheque', { form: fd });
}

export function useMediaList(f: { q?: string; kind?: MediaKind; unused?: boolean; page: number; perPage: number }) {
  return useQuery({
    queryKey: ['mediatheque', f],
    queryFn: () => api<{ total: number; items: MediaItem[] }>('/api/admin/mediatheque', { query: { q: f.q || undefined, kind: f.kind, unused: f.unused === undefined ? undefined : f.unused ? '1' : '0', page: f.page, perPage: f.perPage } }),
  });
}

/** Vignette d'un média (image ou affiche de vidéo), recadrée sur son point focal. */
export function MediaThumb({ m, size = 120 }: { m: MediaItem; size?: number }) {
  const src = thumbOf(m);
  return (
    <div style={{ position: 'relative', width: '100%', aspectRatio: '4 / 3', maxWidth: size === 0 ? undefined : size * 2, background: '#f1f5f9', borderRadius: 8, overflow: 'hidden' }}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le stockage des médias
        <img src={src} alt={m.alt} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${m.focalX}% ${m.focalY}%` }} />
      )}
      {m.kind === 'video' && <Tag style={{ position: 'absolute', left: 6, bottom: 6, margin: 0 }}>Vidéo · {m.durationS ?? '?'} s</Tag>}
      {m.origine === 'ia' && (
        <Tag color="purple" title="Illustration générée par IA" style={{ position: 'absolute', right: 6, top: 6, margin: 0 }}>
          IA
        </Tag>
      )}
    </div>
  );
}

/** Choix d'un média existant (réutilisation) ou envoi d'un nouveau fichier, dans une fenêtre. */
export function MediaPicker({ open, kind, onClose, onPick }: { open: boolean; kind: MediaKind; onClose: () => void; onPick: (m: MediaItem) => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const list = useMediaList({ q, kind, page, perPage: 24 });
  return (
    <Modal open={open} onCancel={onClose} footer={null} width={960} title={kind === 'image' ? 'Choisir une image' : 'Choisir une vidéo'} destroyOnHidden>
      <Space orientation="vertical" style={{ width: '100%' }} size="middle">
        <Space wrap>
          <Input.Search allowClear placeholder="Chercher par titre ou texte alternatif" onSearch={(v) => { setQ(v); setPage(1); }} style={{ width: 340 }} />
          <Upload
            accept={ACCEPT[kind]}
            showUploadList={false}
            beforeUpload={async (file) => {
              setUploading(true);
              try {
                const m = await uploadToLibrary(file, { title: file.name.replace(/\.[^.]+$/, '') });
                void qc.invalidateQueries({ queryKey: ['mediatheque'] });
                onPick(m);
              } catch (e) {
                void message.error(errorMessage(e));
              } finally {
                setUploading(false);
              }
              return false;
            }}
          >
            <Button type="primary" icon={<UploadOutlined />} loading={uploading}>
              {kind === 'image' ? 'Envoyer une image' : 'Envoyer une vidéo (30 s max.)'}
            </Button>
          </Upload>
        </Space>
        {uploading && kind === 'video' && <Typography.Text type="secondary">Compression de la vidéo en cours (quelques secondes)…</Typography.Text>}
        <Spin spinning={list.isPending}>
          {list.data?.items.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
              {list.data.items.map((m) => (
                <Card key={m.id} size="small" hoverable onClick={() => onPick(m)} styles={{ body: { padding: 8 } }}>
                  <MediaThumb m={m} size={0} />
                  <Typography.Text ellipsis style={{ display: 'block', marginTop: 6, fontSize: 12 }}>{m.title || m.alt || 'Sans titre'}</Typography.Text>
                </Card>
              ))}
            </div>
          ) : (
            !list.isPending && <Empty description="Aucun média : envoyez un fichier." />
          )}
        </Spin>
        {(list.data?.total ?? 0) > 24 && <Pagination current={page} pageSize={24} total={list.data?.total} onChange={setPage} showSizeChanger={false} />}
      </Space>
    </Modal>
  );
}

export function KindFilter({ value, onChange }: { value: MediaKind | 'all'; onChange: (v: MediaKind | 'all') => void }) {
  return <Segmented value={value} onChange={(v) => onChange(v as MediaKind | 'all')} options={[{ value: 'all', label: 'Tout' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Vidéos' }]} />;
}
