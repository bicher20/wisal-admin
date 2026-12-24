'use client';

import { ProForm, ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { App, Upload, type UploadFile } from 'antd';
import { useState } from 'react';
import { api, explain } from '@/lib/api';
import { saved, useAction } from '@/lib/hooks';
import { OwnerSelect } from '@/components/content/shared';
import { useCategories } from './use-categories';
import { ModalForm } from '@/components/keep-draft';

type Values = { ownerId: string; categoryId: string; name: string; brand?: string; model?: string; description: string; condition: 'used' | 'refurbished'; basePrice: number; yearOfPurchase?: number };

/**
 * Revente de matériel au nom d'un praticien (même parcours que sur le site) : fiche + photos (2 au moins),
 * puis envoi en vérification ; la vérification « Vérifié par Wisal » reste faite par la modération.
 */
export function ResaleForm({ trigger, onSaved }: { trigger: React.ReactElement; onSaved: () => void }) {
  const { message } = App.useApp();
  const cats = useCategories();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const create = useAction(
    async (v: Values) => {
      const r = await api<{ id: string }>('/api/admin/equip/resales', { body: v });
      // La fiche existe : un refus des photos ou de l'envoi laisse un brouillon à compléter, jamais une seconde fiche
      const pics = files.map((f) => f.originFileObj).filter(Boolean) as File[];
      try {
        if (pics.length) {
          const fd = new FormData();
          for (const f of pics) fd.append('photos', f);
          await api(`/api/admin/equip/products/${r.id}/photos`, { form: fd });
        }
        if (pics.length < 2) return 'draft' as const;
        await api(`/api/admin/equip/resales/${r.id}/submit`, { body: {} });
        return 'submitted' as const;
      } catch (e) {
        void message.warning(`Revente créée en brouillon, à compléter : ${explain(e)}`, 6);
        return 'incomplete' as const;
      }
    },
    {
      onSuccess: (r) => {
        if (r === 'submitted') void message.success('Revente créée et envoyée en vérification');
        if (r === 'draft') void message.success('Revente créée en brouillon : ajoutez 2 photos puis envoyez-la en vérification');
        setFiles([]);
        onSaved();
      },
    },
  );
  return (
    <ModalForm<Values>
      title="Revente au nom d’un praticien"
      trigger={trigger}
      width={640}
      modalProps={{ destroyOnHidden: true }}
      submitter={{ searchConfig: { submitText: 'Créer', resetText: 'Annuler' } }}
      onFinish={(v) => saved(create.mutateAsync(v))}
    >
      <ProForm.Item name="ownerId" label="Praticien vendeur" rules={[{ required: true, message: 'Choisissez le compte du praticien.' }]} tooltip="Il retrouve la revente dans son espace et reçoit les demandes.">
        <OwnerSelect />
      </ProForm.Item>
      <ProFormSelect name="categoryId" label="Catégorie" rules={[{ required: true, message: 'Choisissez une catégorie.' }]} fieldProps={{ options: cats.options, showSearch: true }} />
      <ProFormText name="name" label="Matériel" rules={[{ required: true, min: 3, max: 160 }]} />
      <ProForm.Group>
        <ProFormText name="brand" label="Marque" width="sm" />
        <ProFormText name="model" label="Modèle" width="sm" />
      </ProForm.Group>
      <ProFormTextArea name="description" label="Description" rules={[{ required: true, min: 30, max: 5000, message: '30 caractères au moins.' }]} fieldProps={{ rows: 4, showCount: true, maxLength: 5000 }} />
      <ProForm.Group>
        <ProFormSelect name="condition" label="État" width="sm" rules={[{ required: true }]} options={[{ value: 'used', label: 'Occasion' }, { value: 'refurbished', label: 'Reconditionné' }]} />
        <ProFormDigit name="basePrice" label="Prix (MAD)" width="sm" min={100} rules={[{ required: true }]} fieldProps={{ precision: 0 }} />
        <ProFormDigit name="yearOfPurchase" label="Année d’achat" width="xs" min={1990} max={2100} fieldProps={{ precision: 0 }} />
      </ProForm.Group>
      <ProForm.Item label="Photos (2 au moins pour la vérification)">
        <Upload listType="picture-card" multiple accept="image/jpeg,image/png,image/webp" fileList={files} beforeUpload={() => false} onChange={({ fileList }) => setFiles(fileList.slice(0, 10))}>
          {files.length < 10 ? 'Ajouter' : null}
        </Upload>
      </ProForm.Item>
    </ModalForm>
  );
}
