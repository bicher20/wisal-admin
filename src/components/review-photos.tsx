'use client';

import { Alert, Image, Space, Tag, Typography } from 'antd';

export type ReviewPhoto = { id: string; caption?: string | null; small: string; large: string };

/** Photos à voir avant de publier, avec leur légende ; `fresh` : celles ajoutées depuis le premier affichage. */
export function ReviewPhotos({ photos, of, fresh }: { photos: ReviewPhoto[]; of: string; fresh?: Set<string> }) {
  return (
    <div>
      <Typography.Title level={5}>Photos ({photos.length})</Typography.Title>
      {photos.length ? (
        <Image.PreviewGroup>
          <Space wrap align="start">
            {photos.map((ph, i) => (
              <Space key={ph.id} orientation="vertical" size={2} style={{ width: 104 }}>
                <Image src={ph.small} alt={ph.caption || `Photo ${i + 1} ${of}`} width={104} height={78} style={{ objectFit: 'cover', borderRadius: 8 }} preview={{ src: ph.large }} />
                {fresh?.has(ph.id) && <Tag color="warning">Nouvelle</Tag>}
                {ph.caption && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{ph.caption}</Typography.Text>}
              </Space>
            ))}
          </Space>
        </Image.PreviewGroup>
      ) : (
        <Typography.Text type="secondary">Aucune photo.</Typography.Text>
      )}
    </div>
  );
}

/** Version changée entre l'affichage et la décision : `labels` = ce qui a changé. */
export function ChangedNotice({ labels }: { labels: string[] }) {
  if (!labels.length) return null;
  return <Alert type="warning" showIcon title="Modifiée depuis son affichage" description={`Rien n’a été publié. Ont changé : ${labels.join(', ')}. La nouvelle version est affichée : relisez-la, puis décidez.`} />;
}
