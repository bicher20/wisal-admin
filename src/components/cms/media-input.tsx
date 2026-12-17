'use client';

import { App, Button, Space, Upload } from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { mediaPreview } from '@/lib/env';

/** Champ image du CMS : envoi à l'API (convertie en WebP, métadonnées retirées), valeur = clé « cms/… ». */
export function MediaInput({ value, onChange }: { value?: string | null; onChange?: (key: string | null) => void }) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  return (
    <Space align="start">
      {value && (
        // eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le stockage des médias
        <img src={mediaPreview(value)} alt="" width={120} height={80} style={{ objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />
      )}
      <Space orientation="vertical">
        <Upload
          accept="image/jpeg,image/png,image/webp"
          showUploadList={false}
          beforeUpload={async (file) => {
            setLoading(true);
            try {
              const fd = new FormData();
              fd.append('file', file);
              const r = await api<{ key: string }>('/api/admin/cms/media', { form: fd });
              onChange?.(r.key);
            } catch (e) {
              void message.error(errorMessage(e));
            } finally {
              setLoading(false);
            }
            return false;
          }}
        >
          <Button loading={loading}>{value ? 'Remplacer l’image' : 'Choisir une image'}</Button>
        </Upload>
        {value && (
          <Button size="small" type="link" onClick={() => onChange?.(null)}>
            Retirer
          </Button>
        )}
      </Space>
    </Space>
  );
}
