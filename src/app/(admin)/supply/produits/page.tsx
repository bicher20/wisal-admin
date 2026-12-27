'use client';

import { ProFormDigit, ProFormGroup, ProFormList, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Button, Descriptions, Drawer, Image, Segmented, Space, Table, Tag, Typography, Upload } from 'antd';
import { trashDuration, useTrashConfirm, useTrashDays } from '@/components/content/shared';
import { useRef, useState } from 'react';
import { categoryOptions, PRODUCT_STATUS, useSupplyCategories, variantBody, variantChanges, variantInitial, type Product, type Variant, type VariantForm, VAT_OPTIONS } from '@/components/supply/api';
import { QueryState } from '@/components/query-state';
import { ImageOrigin, OriginHelp } from '@/components/image-origin';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { changedFields, NOTHING, refuseUnseen } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { fmtCents } from '@/lib/rubrics';
import { ExampleTag } from '@/components/example-tag';
import { ModalForm } from '@/components/keep-draft';

type ProductForm = { name: string; brand?: string; description?: string; categoryId?: string | null; status?: Product['status']; featured?: boolean; vatRateBp?: number; variants?: VariantForm[] };

const productBody = (v: ProductForm) => ({ name: v.name, brand: v.brand || null, description: v.description ?? '', categoryId: v.categoryId ?? null, status: v.status, featured: !!v.featured, vatRateBp: v.vatRateBp });
const productInitial = (p: Product): ProductForm => ({ name: p.name, brand: p.brand ?? undefined, description: p.description ?? undefined, categoryId: p.categoryId, status: p.status, featured: p.featured, vatRateBp: p.vatRateBp });

function VariantFields() {
  return (
    <>
      <ProFormGroup>
        <ProFormText name="sku" label="Référence (SKU)" width="sm" rules={[{ required: true, pattern: /^[A-Za-z0-9._-]{2,40}$/, message: 'Lettres, chiffres, . _ -' }]} />
        <ProFormText name="label" label="Libellé" width="sm" placeholder="Boîte de 100" rules={[{ required: true, max: 80 }]} />
      </ProFormGroup>
      <ProFormGroup>
        <ProFormDigit name="priceMad" label="Prix TTC (MAD)" width="xs" min={0} fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
        <ProFormDigit name="compareAtMad" label="Prix barré (MAD)" width="xs" min={0} fieldProps={{ precision: 2 }} />
        <ProFormDigit name="stock" label="Stock" width="xs" min={0} max={1_000_000} rules={[{ required: true }]} />
        <ProFormSwitch name="active" label="Active" />
      </ProFormGroup>
      <ProFormList name="tiers" label="Prix dégressifs (6 paliers au plus)" max={6} creatorButtonProps={{ creatorButtonText: 'Ajouter un palier' }} copyIconProps={false}>
        <ProFormGroup>
          <ProFormDigit name="minQty" label="À partir de" width="xs" min={2} max={10_000} rules={[{ required: true }]} fieldProps={{ addonAfter: 'unités' }} />
          <ProFormDigit name="unitPriceMad" label="Prix unitaire (MAD)" width="xs" min={0} fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
        </ProFormGroup>
      </ProFormList>
    </>
  );
}

function NewProduct({ onDone }: { onDone: () => void }) {
  const cats = useSupplyCategories();
  const create = useAction(
    (v: ProductForm) =>
      api<Product>('/api/admin/supply/products', {
        body: { name: v.name, brand: v.brand || null, description: v.description || undefined, categoryId: v.categoryId ?? null, status: v.status ?? 'draft', featured: !!v.featured, vatRateBp: v.vatRateBp ?? 2000, variants: (v.variants ?? []).map(variantBody) },
      }),
    { success: 'Produit créé', onSuccess: onDone },
  );
  return (
    <ModalForm<ProductForm>
      title="Nouveau produit"
      width={760}
      trigger={<Button type="primary">Nouveau produit</Button>}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={{ status: 'draft', featured: false, vatRateBp: 2000, variants: [{ sku: '', label: 'Unité', priceMad: undefined, stock: 0, active: true, tiers: [] }] }}
      onFinish={async (v) => {
        await create.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 3, max: 160 }]} />
      <ProFormGroup>
        <ProFormText name="brand" label="Marque" width="md" rules={[{ max: 80 }]} />
        <ProFormSelect name="categoryId" label="Catégorie" width="md" allowClear options={categoryOptions(cats.data)} />
      </ProFormGroup>
      <ProFormTextArea name="description" label="Description" fieldProps={{ rows: 4, maxLength: 20000 }} />
      <ProFormGroup>
        <ProFormSelect name="status" allowClear={false} label="Statut" width="sm" options={Object.entries(PRODUCT_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
        <ProFormSwitch name="featured" label="Mis en avant" />
        <ProFormSelect name="vatRateBp" label="TVA" width="sm" options={VAT_OPTIONS} tooltip="Les prix saisis sont TTC ; la TVA est détaillée sur les reçus et devis." rules={[{ required: true }]} />
      </ProFormGroup>
      <ProFormList name="variants" label="Variantes" min={1} max={30} creatorButtonProps={{ creatorButtonText: 'Ajouter une variante' }} itemRender={({ listDom, action }) => <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 12, marginBottom: 12 }}>{listDom}<div style={{ textAlign: 'right' }}>{action}</div></div>}>
        <VariantFields />
      </ProFormList>
    </ModalForm>
  );
}

function VariantModal({ productId, initial, trigger, onDone }: { productId: string; initial?: Variant; trigger: React.ReactElement; onDone: () => void }) {
  // Variante telle qu'affichée à l'ouverture (la liste peut se rafraîchir derrière) et stock que la personne a vu
  const [opened, setOpened] = useState(initial);
  const [seenStock, setSeenStock] = useState(initial?.stock);
  const save = useAction(
    async (v: VariantForm) => {
      if (!opened) return api(`/api/admin/supply/products/${productId}/variants`, { body: variantBody(v) });
      const changes = variantChanges(opened, v, seenStock);
      if (!Object.keys(changes).length) return null;
      const path = `/api/admin/supply/variants/${opened.id}`;
      if (changes.stock === undefined) return api(path, { method: 'PATCH', body: changes });
      const moved = (now: number) => {
        setSeenStock(now);
        return new ApiError(409, 'STOCK_CHANGED', `Rien n’a été enregistré : le stock est passé de ${seenStock} à ${now} depuis l’ouverture (commandes ou retours). Vérifiez la quantité, puis enregistrez de nouveau ; pour ne pas y toucher, saisissez ${now}.`);
      };
      // Le stock s'écrit en valeur absolue : relu juste avant, pour ne pas effacer une commande passée entre-temps
      const now = (await api<Product>(`/api/admin/supply/products/${productId}`)).variants.find((x) => x.id === opened.id)?.stock;
      if (now !== undefined && now !== seenStock) throw moved(now);
      try {
        // `expectedStock` : l'API vérifie elle-même au moment d'écrire ; une API plus ancienne ne le connaît pas, la relecture suffit alors
        return await apiWithNewFields(path, { method: 'PATCH', body: { ...changes, expectedStock: seenStock } }, ['expectedStock']);
      } catch (e) {
        const stock = e instanceof ApiError && e.code === 'STOCK_CHANGED' ? (e.details as { stock?: number } | undefined)?.stock : undefined;
        throw stock === undefined ? e : moved(stock);
      }
    },
    { success: (r) => (r === null ? NOTHING : 'Variante enregistrée'), onSuccess: onDone },
  );
  return (
    <ModalForm<VariantForm>
      draftId={initial?.id ?? productId}
      title={initial ? `Variante ${initial.sku}` : 'Nouvelle variante'}
      width={640}
      trigger={trigger}
      onOpenChange={(open) => {
        if (!open) return;
        setOpened(initial);
        setSeenStock(initial?.stock);
      }}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? variantInitial(initial) : { active: true, stock: 0, tiers: [] }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <VariantFields />
    </ModalForm>
  );
}

function ProductPanel({ id, onChanged, onClose }: { id: string; onChanged: () => void; onClose: () => void }) {
  const cats = useSupplyCategories();
  const q = useQuery({ queryKey: ['supply-product', id], queryFn: () => api<Product>(`/api/admin/supply/products/${id}`) });
  const refresh = () => {
    void q.refetch();
    onChanged();
  };
  const [opened, setOpened] = useState<Product | undefined>();
  const update = useAction(
    async (v: ProductForm) => {
      const changes = opened ? changedFields(productBody(productInitial(opened)), productBody(v)) : productBody(v);
      if (opened && changes.status === 'active') {
        // Mise en vente : fiche, prix et photos doivent être ceux affichés ; le stock bouge sans cesse et ne compte pas
        const shown = (x: Product) => ({ ...x, variants: x.variants.map((y) => ({ ...y, stock: 0 })) });
        refuseUnseen(shown(opened), shown(await api<Product>(`/api/admin/supply/products/${id}`)), { name: 'Nom', brand: 'Marque', description: 'Description', categoryId: 'Catégorie', vatRateBp: 'TVA', variants: 'Variantes et prix', images: 'Photos' });
      }
      return Object.keys(changes).length ? api(`/api/admin/supply/products/${id}`, { method: 'PATCH', body: changes }) : null;
    },
    { success: (r) => (r === null ? NOTHING : 'Produit enregistré'), onSuccess: refresh, onError: (e) => void (e instanceof ApiError && e.code === 'CHANGED_ELSEWHERE' && refresh()) },
  );
  const trashDays = useTrashDays();
  const remove = useAction((reason?: string) => api<{ orders?: number }>(`/api/admin/supply/products/${id}`, { method: 'DELETE', body: reason ? { reason } : {} }), { success: `Produit mis à la corbeille (restaurable pendant ${trashDuration(trashDays)})`, onSuccess: () => { onChanged(); onClose(); } });
  const trashConfirm = useTrashConfirm();
  const delImage = useAction((imageId: string) => api(`/api/admin/supply/products/${id}/images/${imageId}`, { method: 'DELETE' }), { success: 'Photo retirée', onSuccess: refresh });
  const upload = useAction(
    (files: File[]) => {
      const form = new FormData();
      for (const f of files) form.append('images', f);
      return api(`/api/admin/supply/products/${id}/images`, { form });
    },
    { success: 'Photos ajoutées', onSuccess: refresh },
  );
  const p = q.data;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {p && (
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Descriptions
            bordered
            size="small"
            column={2}
            items={[
              { key: 's', label: 'Statut', children: <Tag color={PRODUCT_STATUS[p.status]?.color}>{PRODUCT_STATUS[p.status]?.label}</Tag> },
              { key: 'u', label: 'Mise à jour', children: fmtDateTime(p.updatedAt) },
            ]}
          />
          <Space>
            <ModalForm<ProductForm>
              draftId={p.id}
              title="Modifier le produit"
              width={720}
              trigger={<Button>Modifier le produit</Button>}
              onOpenChange={(open) => open && setOpened(p)}
              submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
              modalProps={{ destroyOnHidden: true }}
              initialValues={productInitial(p)}
              onFinish={async (v) => {
                await update.mutateAsync(v);
                return true;
              }}
            >
              <ProFormText name="name" label="Nom" rules={[{ required: true, min: 3, max: 160 }]} />
              <ProFormGroup>
                <ProFormText name="brand" label="Marque" width="md" rules={[{ max: 80 }]} />
                <ProFormSelect name="categoryId" label="Catégorie" width="md" allowClear options={categoryOptions(cats.data)} />
              </ProFormGroup>
              <ProFormTextArea name="description" label="Description" fieldProps={{ rows: 6, maxLength: 20000 }} />
              <ProFormGroup>
                <ProFormSelect name="status" allowClear={false} label="Statut" width="sm" options={Object.entries(PRODUCT_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
                <ProFormSwitch name="featured" label="Mis en avant" />
                <ProFormSelect name="vatRateBp" label="TVA" width="sm" options={VAT_OPTIONS} tooltip="Les prix saisis sont TTC ; la TVA est détaillée sur les reçus et devis." rules={[{ required: true }]} />
              </ProFormGroup>
            </ModalForm>
            {p.status === 'active' && (
              <a href={`${env.NEXT_PUBLIC_SITE_URL}/supply/${p.slug}`} target="_blank" rel="noreferrer">
                Voir sur la boutique
              </a>
            )}
            <Button danger onClick={() => trashConfirm(p.name, 'Un produit déjà commandé n’est jamais effacé définitivement (historique des commandes).', (reason) => remove.mutateAsync(reason))} data-testid="supply-trash">
              Mettre à la corbeille
            </Button>
          </Space>
          <div>
            <Space style={{ justifyContent: 'space-between', width: '100%' }}>
              <Typography.Title level={5}>Variantes, prix et stock</Typography.Title>
              <VariantModal productId={p.id} trigger={<Button size="small">Ajouter une variante</Button>} onDone={refresh} />
            </Space>
            <Table<Variant>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={p.variants}
              columns={[
                { title: 'SKU', dataIndex: 'sku', render: (s: string) => <Typography.Text code>{s}</Typography.Text> },
                { title: 'Libellé', dataIndex: 'label' },
                { title: 'Prix', render: (_, v) => <Space orientation="vertical" size={0}>{fmtCents(v.priceCents)}{v.compareAtCents && <Typography.Text delete type="secondary">{fmtCents(v.compareAtCents)}</Typography.Text>}</Space> },
                { title: 'Paliers', render: (_, v) => (v.tiers ?? []).map((t) => <Tag key={t.minQty}>≥ {t.minQty} : {fmtCents(t.unitPriceCents)}</Tag>) },
                { title: 'Stock', dataIndex: 'stock', render: (s: number) => (s === 0 ? <Tag color="error">Rupture</Tag> : s <= 5 ? <Tag color="warning">{s}</Tag> : s) },
                { title: '', render: (_, v) => (v.active ? null : <Tag>Inactive</Tag>) },
                { title: '', render: (_, v) => <VariantModal productId={p.id} initial={v} trigger={<a>Modifier</a>} onDone={refresh} /> },
              ]}
            />
          </div>
          <div>
            <Typography.Title level={5}>Photos (10 au plus)</Typography.Title>
            <div style={{ marginBottom: 8 }}><OriginHelp /></div>
            <Space wrap>
              {(p.images ?? []).map((i) => (
                <Space key={i.id} orientation="vertical" align="center">
                  <Image src={i.small} width={96} height={96} style={{ objectFit: 'cover', borderRadius: 8 }} preview={{ src: i.large }} alt={p.name} />
                  <ImageOrigin type="supply_product" image={i} label={p.name} onChange={refresh} />
                  <a onClick={() => delImage.mutate(i.id)}>Retirer</a>
                </Space>
              ))}
              {(p.images ?? []).length < 10 && (
                <Upload
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  showUploadList={false}
                  beforeUpload={(f, list) => {
                    if (f === list[0]) upload.mutate(list.slice(0, 10 - (p.images ?? []).length));
                    return false;
                  }}
                >
                  <Button loading={upload.isPending}>Ajouter des photos</Button>
                </Upload>
              )}
            </Space>
          </div>
        </Space>
      )}
    </QueryState>
  );
}

/** Supply : catalogue (produits, variantes, prix dégressifs, stock, photos). */
export default function SupplyProducts() {
  const ref = useRef<ActionType>(null);
  const [open, setOpen] = useState<Product | null>(null);
  const [view, setView] = useState<'exclude' | 'only'>('exclude');
  const restore = useAction((id: string) => api(`/api/admin/supply/products/${id}/restore`, { body: {} }), { success: 'Produit restauré', onSuccess: () => ref.current?.reload() });
  const cats = useSupplyCategories();
  const catName = (id: string | null) => categoryOptions(cats.data).find((c) => c.value === id)?.label ?? '—';
  return (
    <PageContainer title="Fournitures — produits">
      <ProTable<Product>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ trash: view }}
        toolBarRender={() => [
          <Segmented key="v" value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: 'exclude', label: 'Produits' }, { value: 'only', label: 'Corbeille' }]} />,
          <NewProduct key="n" onDone={() => ref.current?.reload()} />,
        ]}
        request={async (params) => {
          const page = params.current ?? 1;
          const items = (await api<{ items: Product[] }>('/api/admin/supply/products', { query: { page, trash: view } })).items;
          return { data: items, success: true, total: (page - 1) * 50 + items.length + (items.length === 50 ? 1 : 0) };
        }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        onRow={(p) => ({ onClick: () => view === 'exclude' && setOpen(p), style: { cursor: view === 'exclude' ? 'pointer' : 'default' } })}
        columns={[
          ...(view === 'only' ? [{ title: '', key: 'restore', width: 110, render: (_: unknown, p: Product) => <a onClick={() => restore.mutate(p.id)} data-testid={`supply-restore-${p.id}`}>Restaurer</a> }] : []),
          { title: 'Produit', dataIndex: 'name', ellipsis: true, render: (_, p) => <Space><a>{p.name}</a>{p.featured && <Tag color="blue">Mis en avant</Tag>}<ExampleTag row={p} /></Space> },
          { title: 'Marque', dataIndex: 'brand', width: 140 },
          { title: 'Catégorie', dataIndex: 'categoryId', width: 200, render: (_, p) => catName(p.categoryId) },
          { title: 'Prix', key: 'price', width: 150, render: (_, p) => { const prices = p.variants.map((v) => v.priceCents); return prices.length ? (Math.min(...prices) === Math.max(...prices) ? fmtCents(prices[0]) : `dès ${fmtCents(Math.min(...prices))}`) : '—'; } },
          { title: 'Stock', key: 'stock', width: 100, render: (_, p) => { const s = p.variants.reduce((n, v) => n + v.stock, 0); return s === 0 ? <Tag color="error">Rupture</Tag> : s; } },
          { title: 'Statut', dataIndex: 'status', width: 110, render: (_, p) => <Tag color={PRODUCT_STATUS[p.status]?.color}>{PRODUCT_STATUS[p.status]?.label ?? p.status}</Tag> },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={820} title={open?.name} destroyOnHidden>
        {open && (
          <ProductPanel
            id={open.id}
            onChanged={() => ref.current?.reload()}
            onClose={() => setOpen(null)}
          />
        )}
      </Drawer>
    </PageContainer>
  );
}
