'use client';

import { ModalForm, PageContainer, ProCard, ProForm, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea, ProTable, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Col, Row, Tag } from 'antd';
import { useRef } from 'react';
import { QueryState } from '@/components/query-state';
import { VAT_OPTIONS } from '@/components/supply/api';
import { api } from '@/lib/api';
import { loaded, useAction } from '@/lib/hooks';
import { centsToMad, fmtCents, madToCents } from '@/lib/rubrics';

type City = { id: string; city: string; feeCents: number; active: boolean };
type Seller = { name: string; legalMentions: string; contactEmail: string; contactPhone: string };
type Shipping = { freeThresholdCents: number; defaultFeeCents: number | null };
type Checkout = { cod: boolean; cmi: boolean; quoteValidityDays: number };

function CityModal({ initial, trigger, onDone }: { initial?: City; trigger: React.ReactElement; onDone: () => void }) {
  type F = { city: string; feeMad: number; active?: boolean };
  const save = useAction(
    (v: F) => {
      const body = { city: v.city, feeCents: madToCents(v.feeMad) ?? 0, active: v.active ?? true };
      return initial ? api(`/api/admin/supply/shipping-cities/${initial.id}`, { method: 'PUT', body }) : api('/api/admin/supply/shipping-cities', { body });
    },
    { success: 'Tarif enregistré', onSuccess: onDone },
  );
  return (
    <ModalForm<F>
      title={initial ? `Livraison à ${initial.city}` : 'Nouvelle ville'}
      trigger={trigger}
      width={420}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { city: initial.city, feeMad: centsToMad(initial.feeCents), active: initial.active } : { feeMad: 0, active: true }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="city" label="Ville" rules={[{ required: true, min: 2, max: 80 }]} />
      <ProFormDigit name="feeMad" label="Frais de livraison (MAD)" min={0} fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
      <ProFormSwitch name="active" label="Livrée" />
    </ModalForm>
  );
}

function Cities() {
  const { modal } = App.useApp();
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  const del = useAction((id: string) => api(`/api/admin/supply/shipping-cities/${id}`, { method: 'DELETE' }), { success: 'Ville retirée', onSuccess: reload });
  return (
    <ProTable<City>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      headerTitle="Tarifs par ville"
      toolBarRender={() => [<CityModal key="n" trigger={<Button type="primary">Ajouter une ville</Button>} onDone={reload} />]}
      request={async () => ({ data: (await api<{ items: City[] }>('/api/admin/supply/shipping-cities')).items, success: true })}
      pagination={{ pageSize: 30, showSizeChanger: false }}
      columns={[
        { title: 'Ville', dataIndex: 'city' },
        { title: 'Frais', dataIndex: 'feeCents', render: (_, c) => (c.feeCents ? fmtCents(c.feeCents) : 'Gratuit') },
        { title: 'État', dataIndex: 'active', render: (_, c) => (c.active ? <Tag color="success">Livrée</Tag> : <Tag>Suspendue</Tag>) },
        {
          title: '',
          valueType: 'option',
          render: (_, c) => [
            <CityModal key="e" initial={c} trigger={<a>Modifier</a>} onDone={reload} />,
            <a key="d" onClick={() => modal.confirm({ title: `Retirer ${c.city} ?`, okText: 'Retirer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(c.id) })}>
              Retirer
            </a>,
          ],
        },
      ]}
    />
  );
}

const putSetting = (key: string, value: unknown) => api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } });

/** Supply : livraison (villes, seuil de gratuité), identité du vendeur affichée sur reçus et devis, moyens de paiement. */
export default function SupplySettings() {
  const settings = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Record<string, unknown>>('/api/admin/settings') });
  const seller = settings.data?.['supply.seller'] as Seller | undefined;
  const shipping = settings.data?.['supply.shipping'] as Shipping | undefined;
  const checkout = settings.data?.['supply.checkout'] as Checkout | undefined;
  const vat = settings.data?.['supply.vat'] as { defaultRateBp: number; shippingRateBp: number } | undefined;
  const save = useAction(async (v: { key: string; value: unknown }) => {
    loaded(settings.data?.[v.key]);
    return putSetting(v.key, v.value);
  }, { success: 'Réglage enregistré', invalidate: [['settings']] });
  return (
    <PageContainer title="Fournitures — livraison, vendeur, TVA et paiement">
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Cities />
        </Col>
        <Col xs={24} xl={12}>
          <QueryState isPending={settings.isPending} error={settings.error}>
            <ProCard title="Livraison" variant="outlined" style={{ marginBottom: 16 }}>
              <ProForm<{ freeMad: number; defaultMad?: number | null }>
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                initialValues={{ freeMad: centsToMad(shipping?.freeThresholdCents), defaultMad: centsToMad(shipping?.defaultFeeCents) ?? null }}
                onFinish={async (v) => {
                  await save.mutateAsync({ key: 'supply.shipping', value: { freeThresholdCents: madToCents(v.freeMad) ?? 0, defaultFeeCents: madToCents(v.defaultMad ?? null) } });
                  return true;
                }}
              >
                <ProFormDigit name="freeMad" label="Livraison offerte dès (MAD)" min={0} fieldProps={{ precision: 2 }} tooltip="0 : jamais offerte. Calculé après remise." rules={[{ required: true }]} />
                <ProFormDigit name="defaultMad" label="Frais pour une ville non listée (MAD)" min={0} fieldProps={{ precision: 2 }} tooltip="Vide : les villes non listées sont refusées." />
              </ProForm>
            </ProCard>
            <ProCard title="Vendeur (reçus, devis, mentions)" variant="outlined" style={{ marginBottom: 16 }}>
              <ProForm<Seller>
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                initialValues={seller}
                onFinish={async (v) => {
                  await save.mutateAsync({ key: 'supply.seller', value: { name: v.name, legalMentions: v.legalMentions ?? '', contactEmail: v.contactEmail ?? '', contactPhone: v.contactPhone ?? '' } });
                  return true;
                }}
              >
                <ProFormText name="name" label="Raison sociale affichée" rules={[{ required: true, min: 2, max: 120 }]} />
                <ProFormTextArea name="legalMentions" label="Mentions légales et fiscales" tooltip="Laisser vide (recommandé) : mentions reprises de Paramètres › Société et contact (forme, capital, RC, ICE et IF s’ils sont renseignés, siège)." placeholder="Vide = identité de la société (Paramètres › Société et contact)" fieldProps={{ rows: 3, maxLength: 500, showCount: true }} />
                <ProFormText name="contactEmail" label="Email du service client" placeholder="Vide = e-mail de contact de la société" rules={[{ type: 'email', message: 'Email invalide.' }, { max: 200 }]} />
                <ProFormText name="contactPhone" label="Téléphone du service client" placeholder="Vide = téléphone de la société" rules={[{ max: 40 }]} />
              </ProForm>
            </ProCard>
            <ProCard title="TVA (prix saisis TTC)" variant="outlined" style={{ marginBottom: 16 }}>
              <ProForm<{ defaultRateBp: number; shippingRateBp: number }>
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                initialValues={vat}
                onFinish={async (v) => {
                  await save.mutateAsync({ key: 'supply.vat', value: { defaultRateBp: v.defaultRateBp, shippingRateBp: v.shippingRateBp } });
                  return true;
                }}
              >
                <ProFormSelect name="defaultRateBp" label="Taux des nouveaux produits" options={VAT_OPTIONS} tooltip="20 % sur tous les produits (décision du 18/12, comme allmedicaldental). Modifiable produit par produit." rules={[{ required: true }]} />
                <ProFormSelect name="shippingRateBp" label="Taux appliqué aux frais de livraison" options={VAT_OPTIONS} rules={[{ required: true }]} />
              </ProForm>
            </ProCard>
            <ProCard title="Paiement et devis" variant="outlined">
              <ProForm<Checkout>
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                initialValues={checkout}
                onFinish={async (v) => {
                  await save.mutateAsync({ key: 'supply.checkout', value: { cod: !!v.cod, cmi: !!v.cmi, quoteValidityDays: v.quoteValidityDays } });
                  return true;
                }}
              >
                <ProFormSwitch name="cod" label="Paiement à la livraison" />
                <ProFormSwitch name="cmi" label="Carte bancaire (CMI)" />
                <ProFormDigit name="quoteValidityDays" label="Validité des devis (jours)" min={1} max={90} rules={[{ required: true }]} />
              </ProForm>
            </ProCard>
          </QueryState>
        </Col>
      </Row>
    </PageContainer>
  );
}
