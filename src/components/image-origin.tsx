'use client';

import { Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

export type Origin = 'photo' | 'partenaire' | 'capture' | 'document' | 'illustration';
/** Fiche à laquelle l'image appartient (route PATCH /api/admin/images/<type>/<id>). */
export type ImageOwner = 'listing' | 'product' | 'supply_product' | 'pro_profile' | 'organization' | 'inspiration';

const ORIGINS: Record<Origin, string> = {
  photo: 'Vraie photo',
  partenaire: 'Photo fournie par un partenaire',
  capture: 'Capture d’écran',
  document: 'Plan ou document',
  illustration: 'Illustration ou dessin',
};
/** Seules vraies photos : les autres images ne sont ni montrées ni comptées sur le site (même règle que l'API). */
export const isRealPhoto = (i: { origine?: Origin }) => !i.origine || i.origine === 'photo' || i.origine === 'partenaire';

/** Rappel à mettre une fois au-dessus des images. */
export const ORIGIN_HELP = 'Le site ne montre et ne compte que les vraies photos. Sans vraie photo, il écrit « Photo à venir ».';

/** Origine d'une image, à corriger ici : l'API la fixe à l'envoi, l'équipe la rectifie. Absente (API précédente) : rien. */
export function ImageOrigin({ type, image, label, onChange }: { type: ImageOwner; image: { id: string; origine?: Origin }; label: string; onChange: () => void }) {
  const save = useAction((origine: Origin) => api(`/api/admin/images/${type}/${image.id}`, { method: 'PATCH', body: { origine } }), { success: 'Origine enregistrée', onSuccess: onChange });
  if (!image.origine) return null;
  return (
    <Space orientation="vertical" size={2} style={{ width: '100%' }}>
      <Select<Origin> size="small" style={{ width: '100%', minWidth: 104 }} popupMatchSelectWidth={false} aria-label={`Origine : ${label}`} value={image.origine} loading={save.isPending} disabled={save.isPending} onChange={(v) => save.mutate(v)} options={Object.entries(ORIGINS).map(([value, l]) => ({ value: value as Origin, label: l }))} />
      {!isRealPhoto(image) && <Tag color="warning">Pas sur le site</Tag>}
    </Space>
  );
}

export const OriginHelp = () => <Typography.Text type="secondary">{ORIGIN_HELP}</Typography.Text>;
