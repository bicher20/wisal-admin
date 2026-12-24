'use client';

import { ProFormDigit, ProFormList, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { App, Upload, type UploadFile } from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { loaded, useAction } from '@/lib/hooks';
import { CONDITIONS, PRICE_MODES, SERVICES } from '@/lib/labels';
import { useCategories } from './use-categories';
import { ModalForm } from '@/components/keep-draft';

export type AdminProduct = { id: string; slug: string; name: string; brand: string | null; model: string | null; condition: string; priceMode: string; price: number | null; sellerType: 'wisal' | 'practitioner'; verifiedByWisal: boolean; featured: boolean; photo: string | null; sku: string | null; status: string; basePrice: number | null; coefficient: number | null; source: string; sellerName: string | null };

type FormValues = {
  sku?: string;
  categoryId: string;
  name: string;
  brand?: string;
  model?: string;
  description?: string;
  specs?: { key: string; value: string }[];
  condition: string;
  warrantyMonths?: number;
  priceMode: string;
  basePrice?: number;
  coefficient?: number | null;
  services?: string[];
  featured?: boolean;
};

const opts = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label }));

/** Création / modification d'un produit du catalogue Wisal, avec ajout de photos (WebP générées par l'API). */
export function ProductForm({ product, trigger, onSaved }: { product?: AdminProduct; trigger: React.ReactElement; onSaved: () => void }) {
  const { message } = App.useApp();
  const cats = useCategories();
  const [files, setFiles] = useState<UploadFile[]>([]);
  // Fiche complète lue à l'ouverture : sans elle, enregistrer effacerait description, caractéristiques et services
  const [ready, setReady] = useState(!product);
  const save = useAction(async (v: FormValues) => {
    loaded(ready || null);
    const specs = Object.fromEntries((v.specs ?? []).filter((s) => s.key?.trim() && s.value?.trim()).map((s) => [s.key.trim(), s.value.trim()]));
    const body = { ...v, specs, coefficient: v.coefficient ?? null, services: v.services ?? [], featured: !!v.featured };
    const r = product
      ? await api<{ id: string }>(`/api/admin/equip/products/${product.id}`, { method: 'PATCH', body: { ...body, sku: body.sku || undefined, categoryId: body.categoryId || undefined } })
      : await api<{ id: string }>('/api/admin/equip/products', { body: { ...body, sku: body.sku || undefined } });
    const pics = files.map((f) => f.originFileObj).filter(Boolean) as File[];
    if (pics.length) {
      const fd = new FormData();
      for (const f of pics) fd.append('photos', f);
      try {
        await api(`/api/admin/equip/products/${r.id}/photos`, { form: fd });
      } catch (e) {
        void message.warning(`Produit enregistré, mais photos refusées : ${errorMessage(e)}`);
      }
    }
    return r;
  }, { success: product ? 'Produit mis à jour' : 'Produit créé en brouillon', onSuccess: () => { setFiles([]); onSaved(); } });

  return (
    <ModalForm<FormValues>
      draftId={product?.id}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={product ? `Modifier « ${product.name} »` : 'Nouveau produit'}
      trigger={trigger}
      width={760}
      modalProps={{ destroyOnHidden: true }}
      request={async () => {
        if (!product) return { condition: 'new', priceMode: 'quote', specs: [] } as unknown as FormValues;
        setReady(false);
        const d = await api<{ description: string; specs: Record<string, string>; warrantyMonths: number | null; services: string[]; breadcrumb: { slug: string }[] }>(`/api/equip/products/${product.slug}`).catch((e) => {
          void message.error(`Fiche non chargée, rien ne sera enregistré : ${errorMessage(e)}`, 6);
          throw e;
        });
        setReady(true);
        const catSlug = d.breadcrumb.at(-1)?.slug;
        return {
          sku: product.sku ?? undefined,
          categoryId: cats.flat.find((c) => c.slug === catSlug)?.id ?? '',
          name: product.name,
          brand: product.brand ?? undefined,
          model: product.model ?? undefined,
          description: d.description,
          specs: Object.entries(d.specs ?? {}).map(([key, value]) => ({ key, value })),
          condition: product.condition,
          warrantyMonths: d.warrantyMonths ?? undefined,
          priceMode: product.priceMode,
          basePrice: product.basePrice ?? undefined,
          coefficient: product.coefficient,
          services: d.services ?? [],
          featured: product.featured,
        };
      }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
      grid
      rowProps={{ gutter: 16 }}
    >
      <ProFormText name="name" label="Nom" colProps={{ md: 16 }} rules={[{ required: true, min: 3, max: 160 }]} />
      <ProFormText name="sku" label="Référence (SKU)" colProps={{ md: 8 }} rules={[{ pattern: /^[A-Za-z0-9._-]{2,60}$/, message: 'Lettres, chiffres, . _ - (2 à 60).' }]} />
      <ProFormSelect name="categoryId" label="Catégorie" colProps={{ md: 12 }} rules={[{ required: !product, message: 'Choisissez une catégorie.' }]} fieldProps={{ options: cats.options, showSearch: true }} />
      <ProFormText name="brand" label="Marque" colProps={{ md: 6 }} />
      <ProFormText name="model" label="Modèle" colProps={{ md: 6 }} />
      <ProFormSelect name="condition" allowClear={false} label="État" colProps={{ md: 6 }} options={opts(CONDITIONS)} />
      <ProFormSelect name="priceMode" allowClear={false} label="Affichage du prix" colProps={{ md: 6 }} options={opts(PRICE_MODES)} />
      <ProFormDigit name="basePrice" label="Prix de base (MAD HT)" colProps={{ md: 6 }} min={0} max={100_000_000} tooltip="Le prix affiché applique le coefficient de la catégorie ou du produit." />
      <ProFormDigit name="coefficient" label="Coefficient propre" colProps={{ md: 6 }} min={0.1} max={10} fieldProps={{ step: 0.05 }} tooltip="Vide : coefficient de la catégorie, sinon coefficient général." />
      <ProFormDigit name="warrantyMonths" label="Garantie (mois)" colProps={{ md: 6 }} min={0} max={120} />
      <ProFormSelect name="services" label="Services inclus" colProps={{ md: 12 }} mode="multiple" options={opts(SERVICES)} />
      <ProFormSwitch name="featured" label="Mis en avant" colProps={{ md: 6 }} />
      <ProFormTextArea name="description" label="Description" colProps={{ span: 24 }} fieldProps={{ rows: 5, maxLength: 8000, showCount: true }} />
      <ProFormList name="specs" label="Caractéristiques techniques" creatorButtonProps={{ creatorButtonText: 'Ajouter une caractéristique' }} colProps={{ span: 24 }} max={40}>
        <ProFormText name="key" placeholder="Ex. Puissance" rules={[{ required: true, max: 60 }]} colProps={{ md: 10 }} />
        <ProFormText name="value" placeholder="Ex. 1 200 W" rules={[{ required: true, max: 200 }]} colProps={{ md: 12 }} />
      </ProFormList>
      <div style={{ width: '100%', padding: '0 8px' }}>
        <div style={{ marginBottom: 8 }}>Photos (JPG, PNG ou WebP, 10 maximum)</div>
        <Upload listType="picture-card" accept="image/jpeg,image/png,image/webp" multiple maxCount={10} fileList={files} beforeUpload={() => false} onChange={({ fileList }) => setFiles(fileList)}>
          + Ajouter
        </Upload>
      </div>
    </ModalForm>
  );
}
