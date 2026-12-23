'use client';

import { ModalForm, PageContainer, ProFormDateTimePicker, ProFormDateTimeRangePicker, ProFormDependency, ProFormDigit, ProFormGroup, ProFormRadio, ProFormSelect, ProFormSwitch, ProFormText, ProTable, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Button, Tabs, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { allProducts, type Product } from '@/components/supply/api';
import { api, errorMessage } from '@/lib/api';
import { ChangedElsewhere, mergeChanges, stillThere, useOutdatedList } from '@/lib/changes';
import { dayjs, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { centsToMad, fmtCents, madToCents } from '@/lib/rubrics';

type Promo = { id: string; code: string; kind: 'percent' | 'fixed'; value: number; minSubtotalCents: number; maxUses: number | null; usedCount: number; oncePerCustomer: boolean; startsAt: string | null; expiresAt: string | null; active: boolean };
type PromoForm = { code: string; kind: 'percent' | 'fixed'; percent?: number; amountMad?: number; minSubtotalMad?: number; maxUses?: number | null; oncePerCustomer?: boolean; startsAt?: string | null; expiresAt?: string | null; active?: boolean };
type Flash = { id: string; name: string; discountPercent: number; startsAt: string; endsAt: string; active: boolean; productIds: string[] };
type FlashForm = { name: string; discountPercent: number; range: [string, string]; active?: boolean; productIds: string[] };

/** Dates rendues en ISO par les formulaires : sans cela, l'affichage JJ/MM/AAAA devient la valeur (05/12 lu « 12 mai »). */
const isoDates = (d: { toISOString: () => string }) => d.toISOString();
const iso = (d?: string | null) => (d ? dayjs(d).toISOString() : null);
const promoState = (p: { active: boolean; startsAt: string | null; expiresAt?: string | null; endsAt?: string }) => {
  const now = Date.now();
  const end = p.expiresAt ?? p.endsAt;
  if (!p.active) return <Tag>Désactivé</Tag>;
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return <Tag color="blue">Programmé</Tag>;
  if (end && new Date(end).getTime() < now) return <Tag>Terminé</Tag>;
  return <Tag color="success">Actif</Tag>;
};

const NOTHING = 'Aucune modification à enregistrer';
/** Corps complet d'un code : l'API exige tous les champs. Type et valeur vont ensemble (10 % n'est pas 10 MAD). */
const promoFields = (p: Promo) => ({ code: p.code, remise: { kind: p.kind, value: p.value }, minSubtotalCents: p.minSubtotalCents, maxUses: p.maxUses, oncePerCustomer: p.oncePerCustomer, startsAt: iso(p.startsAt), expiresAt: iso(p.expiresAt), active: p.active });
type PromoFields = ReturnType<typeof promoFields>;
const promoBody = ({ remise, ...rest }: PromoFields) => ({ ...rest, ...remise });
const PROMO_LABELS = { code: 'Code', remise: 'Remise', minSubtotalCents: 'Panier minimum', maxUses: 'Utilisations max.', oncePerCustomer: 'Une fois par client', startsAt: 'Début', expiresAt: 'Fin', active: 'Actif' };
/** Produits triés : l'API les rend sans ordre garanti, et l'ordre ne compte pas. */
const flashFields = (f: Flash) => ({ name: f.name, discountPercent: f.discountPercent, startsAt: iso(f.startsAt), endsAt: iso(f.endsAt), active: f.active, productIds: [...f.productIds].sort() });
type FlashFields = ReturnType<typeof flashFields>;
const FLASH_LABELS = { name: 'Nom', discountPercent: 'Remise', startsAt: 'Début', endsAt: 'Fin', active: 'Active', productIds: 'Produits' };

function PromoModal({ initial, trigger, onDone }: { initial?: Promo; trigger: React.ReactElement; onDone: () => void }) {
  const [opened, setOpened] = useState(initial && promoFields(initial));
  const outdated = useOutdatedList(onDone);
  const save = useAction(
    async (v: PromoForm) => {
      const after: PromoFields = {
        code: v.code.trim().toUpperCase(),
        remise: { kind: v.kind, value: v.kind === 'percent' ? (v.percent ?? 0) : (madToCents(v.amountMad) ?? 0) },
        minSubtotalCents: madToCents(v.minSubtotalMad) ?? 0,
        maxUses: v.maxUses ?? null,
        oncePerCustomer: !!v.oncePerCustomer,
        startsAt: iso(v.startsAt),
        expiresAt: iso(v.expiresAt),
        active: v.active ?? true,
      };
      if (!initial || !opened) return api('/api/admin/supply/promos', { body: promoBody(after) });
      // L'API remplace tout le code : il est relu juste avant, et seuls les champs changés ici sont posés dessus
      const now = stillThere((await api<{ items: Promo[] }>('/api/admin/supply/promos')).items, initial.id);
      const diff = mergeChanges(opened, promoFields(now), after, PROMO_LABELS);
      return diff && api(`/api/admin/supply/promos/${initial.id}`, { method: 'PUT', body: promoBody(diff.merged) });
    },
    { success: (r) => (r === null ? NOTHING : 'Code promo enregistré'), onSuccess: onDone, onError: (e) => { outdated.note(e); if (e instanceof ChangedElsewhere) setOpened(e.seen as PromoFields); } },
  );
  return (
    <ModalForm<PromoForm>
      title={initial ? `Code ${initial.code}` : 'Nouveau code promo'}
      trigger={trigger}
      onOpenChange={(open) => {
        if (open) setOpened(initial && promoFields(initial));
        else outdated.closed();
      }}
      dateFormatter={isoDates}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={
        initial
          ? { ...initial, percent: initial.kind === 'percent' ? initial.value : undefined, amountMad: initial.kind === 'fixed' ? centsToMad(initial.value) : undefined, minSubtotalMad: centsToMad(initial.minSubtotalCents) }
          : { kind: 'percent', active: true, oncePerCustomer: true }
      }
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="code" label="Code" fieldProps={{ style: { textTransform: 'uppercase' } }} rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{3,40}$/, message: '3 à 40 lettres, chiffres, _ ou -.' }]} />
      <ProFormRadio.Group name="kind" label="Remise" options={[{ value: 'percent', label: 'Pourcentage' }, { value: 'fixed', label: 'Montant fixe' }]} />
      <ProFormDependency name={['kind']}>
        {({ kind }) =>
          kind === 'percent' ? (
            <ProFormDigit name="percent" label="Pourcentage" min={1} max={90} fieldProps={{ addonAfter: '%' }} tooltip="Plafonné à 90 % par la boutique." rules={[{ required: true }]} />
          ) : (
            <ProFormDigit name="amountMad" label="Montant (MAD)" min={0.01} fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
          )
        }
      </ProFormDependency>
      <ProFormGroup>
        <ProFormDigit name="minSubtotalMad" label="Panier minimum (MAD)" width="sm" min={0} fieldProps={{ precision: 2 }} />
        <ProFormDigit name="maxUses" label="Utilisations max." width="xs" min={1} tooltip="Vide : illimité." />
      </ProFormGroup>
      <ProFormGroup>
        <ProFormDateTimePicker name="startsAt" label="Début" fieldProps={{ format: 'DD/MM/YYYY HH:mm' }} />
        <ProFormDateTimePicker name="expiresAt" label="Fin" fieldProps={{ format: 'DD/MM/YYYY HH:mm' }} />
      </ProFormGroup>
      <ProFormGroup>
        <ProFormSwitch name="oncePerCustomer" label="Une fois par client" />
        <ProFormSwitch name="active" label="Actif" />
      </ProFormGroup>
    </ModalForm>
  );
}

function Promos() {
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  return (
    <ProTable<Promo>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      toolBarRender={() => [<PromoModal key="n" trigger={<Button type="primary">Nouveau code</Button>} onDone={reload} />]}
      request={async () => ({ data: (await api<{ items: Promo[] }>('/api/admin/supply/promos')).items, success: true })}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      columns={[
        { title: 'Code', dataIndex: 'code', render: (_, p) => <Typography.Text code>{p.code}</Typography.Text> },
        { title: 'Remise', key: 'v', render: (_, p) => (p.kind === 'percent' ? `${p.value} %` : fmtCents(p.value)) },
        { title: 'Panier min.', dataIndex: 'minSubtotalCents', render: (_, p) => (p.minSubtotalCents ? fmtCents(p.minSubtotalCents) : '—') },
        { title: 'Utilisations', key: 'u', render: (_, p) => `${p.usedCount}${p.maxUses ? ` / ${p.maxUses}` : ''}` },
        { title: 'Validité', key: 'd', render: (_, p) => `${p.startsAt ? fmtDateTime(p.startsAt) : '…'} → ${p.expiresAt ? fmtDateTime(p.expiresAt) : '…'}` },
        { title: 'État', key: 's', render: (_, p) => promoState(p) },
        { title: '', valueType: 'option', render: (_, p) => [<PromoModal key="e" initial={p} trigger={<a>Modifier</a>} onDone={reload} />] },
      ]}
    />
  );
}

function FlashModal({ initial, trigger, onDone }: { initial?: Flash; trigger: React.ReactElement; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  // Lu à l'ouverture seulement
  const products = useQuery({ queryKey: ['supply-products-all'], enabled: open, queryFn: allProducts });
  const known = new Set(products.data?.map((p) => p.id));
  const missing = products.data ? (initial?.productIds ?? []).filter((id) => !known.has(id)) : [];
  // Déjà dans la vente mais absent de la liste (corbeille…) : son nom est lu un par un, il reste dans la vente
  const others = useQuery({
    queryKey: ['supply-products-missing', missing],
    enabled: open && missing.length > 0,
    queryFn: () => Promise.all(missing.map((id) => api<Product>(`/api/admin/supply/products/${id}`).then((p) => ({ id, name: p.name }), () => ({ id, name: null })))),
  });
  const options = [
    ...(products.data ?? []).map((p) => ({ value: p.id, label: p.brand ? `${p.name} · ${p.brand}` : p.name })),
    ...missing.map((value) => {
      const name = others.data?.find((o) => o.id === value)?.name;
      return { value, label: name ? `${name} (absent du catalogue)` : 'Produit introuvable' };
    }),
  ];
  const outdated = useOutdatedList(onDone);
  const [seen, setSeen] = useState(initial && flashFields(initial));
  const save = useAction(
    async (v: FlashForm) => {
      const after: FlashFields = { name: v.name, discountPercent: v.discountPercent, startsAt: iso(v.range[0]), endsAt: iso(v.range[1]), active: v.active ?? true, productIds: [...v.productIds].sort() };
      if (!initial || !seen) return api('/api/admin/supply/flash-sales', { body: after });
      const now = stillThere((await api<{ items: Flash[] }>('/api/admin/supply/flash-sales')).items, initial.id);
      const diff = mergeChanges(seen, flashFields(now), after, FLASH_LABELS);
      return diff && api(`/api/admin/supply/flash-sales/${initial.id}`, { method: 'PUT', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Vente flash enregistrée'), onSuccess: onDone, onError: (e) => { outdated.note(e); if (e instanceof ChangedElsewhere) setSeen(e.seen as FlashFields); } },
  );
  return (
    <ModalForm<FlashForm>
      title={initial ? `Vente flash « ${initial.name} »` : 'Nouvelle vente flash'}
      trigger={trigger}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setSeen(initial && flashFields(initial));
        else outdated.closed();
      }}
      dateFormatter={isoDates}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, range: [initial.startsAt, initial.endsAt] } : { discountPercent: 15, active: true, productIds: [] }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 120 }]} />
      <ProFormDigit name="discountPercent" label="Remise" min={1} max={90} fieldProps={{ addonAfter: '%' }} rules={[{ required: true }]} />
      <ProFormDateTimeRangePicker name="range" label="Période" fieldProps={{ format: 'DD/MM/YYYY HH:mm' }} rules={[{ required: true }]} />
      <ProFormSelect
        name="productIds"
        label="Produits"
        mode="multiple"
        showSearch
        fieldProps={{ loading: products.isFetching, optionFilterProp: 'label', notFoundContent: products.error ? errorMessage(products.error) : products.isFetching ? 'Chargement du catalogue…' : 'Aucun produit ne correspond' }}
        options={options}
        rules={[{ required: true, type: 'array', min: 1, message: 'Choisissez au moins un produit.' }]}
      />
      <ProFormSwitch name="active" label="Active" />
    </ModalForm>
  );
}

function FlashSales() {
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  return (
    <ProTable<Flash>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      toolBarRender={() => [<FlashModal key="n" trigger={<Button type="primary">Nouvelle vente flash</Button>} onDone={reload} />]}
      request={async () => ({ data: (await api<{ items: Flash[] }>('/api/admin/supply/flash-sales')).items, success: true })}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      columns={[
        { title: 'Nom', dataIndex: 'name' },
        { title: 'Remise', dataIndex: 'discountPercent', render: (_, f) => `${f.discountPercent} %` },
        { title: 'Produits', key: 'n', render: (_, f) => f.productIds.length },
        { title: 'Période', key: 'p', render: (_, f) => `${fmtDateTime(f.startsAt)} → ${fmtDateTime(f.endsAt)}` },
        { title: 'État', key: 's', render: (_, f) => promoState(f) },
        { title: '', valueType: 'option', render: (_, f) => [<FlashModal key="e" initial={f} trigger={<a>Modifier</a>} onDone={reload} />] },
      ]}
    />
  );
}

/** Supply : codes promo et ventes flash. */
export default function SupplyPromotions() {
  return (
    <PageContainer title="Fournitures — promotions">
      <Tabs
        destroyOnHidden
        items={[
          { key: 'codes', label: 'Codes promo', children: <Promos /> },
          { key: 'flash', label: 'Ventes flash', children: <FlashSales /> },
        ]}
      />
    </PageContainer>
  );
}
