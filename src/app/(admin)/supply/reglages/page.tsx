'use client';

import { ProCard, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Col, Row, Tag } from 'antd';
import { useRef } from 'react';
import { QueryState } from '@/components/query-state';
import { SettingForm, type Settings } from '@/components/settings/setting-form';
import { VAT_OPTIONS } from '@/components/supply/api';
import { api } from '@/lib/api';
import { NOTHING, stillThere, useWholeEdit } from '@/lib/changes';
import { useAction } from '@/lib/hooks';
import { centsToMad, fmtCents, madToCents } from '@/lib/rubrics';
import { ModalForm } from '@/components/keep-draft';

type City = { id: string; city: string; feeCents: number; active: boolean };
type Seller = { name: string; legalMentions: string; contactEmail: string; contactPhone: string };
type Shipping = { freeThresholdCents: number; defaultFeeCents: number | null };
type Checkout = { cod: boolean; cmi: boolean; quoteValidityDays: number };

const cityFields = (c: City) => ({ city: c.city, feeCents: c.feeCents, active: c.active });

function CityModal({ initial, trigger, onDone }: { initial?: City; trigger: React.ReactElement; onDone: () => void }) {
  type F = { city: string; feeMad: number; active?: boolean };
  const edit = useWholeEdit(initial && cityFields(initial), { city: 'Ville', feeCents: 'Frais de livraison', active: 'Livrée' }, onDone);
  const save = useAction(
    async (v: F) => {
      const body = { city: v.city, feeCents: madToCents(v.feeMad) ?? 0, active: v.active ?? true };
      if (!initial) return api('/api/admin/supply/shipping-cities', { body });
      const diff = await edit.merge(body, async () => cityFields(stillThere((await api<{ items: City[] }>('/api/admin/supply/shipping-cities')).items, initial.id)));
      return diff && api(`/api/admin/supply/shipping-cities/${initial.id}`, { method: 'PUT', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Tarif enregistré'), onSuccess: onDone, onError: edit.onError },
  );
  return (
    <ModalForm<F>
      draftId={initial?.id}
      title={initial ? `Livraison à ${initial.city}` : 'Nouvelle ville'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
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

const SAVED = 'Réglage enregistré';

/** Supply : livraison (villes, seuil de gratuité), identité du vendeur affichée sur reçus et devis, moyens de paiement. */
export default function SupplySettings() {
  const settings = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Settings>('/api/admin/settings') });
  const s = settings.data;
  return (
    <PageContainer title="Fournitures — livraison, vendeur, TVA et paiement">
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Cities />
        </Col>
        <Col xs={24} xl={12}>
          <QueryState isPending={settings.isPending} error={settings.error}>
            {s && (
              <>
                <ProCard title="Livraison" variant="outlined" style={{ marginBottom: 16 }}>
                  <SettingForm
                    name="livraison"
                    s={s}
                    success={SAVED}
                    toForm={(x) => ({ freeMad: centsToMad((x['supply.shipping'] as Shipping | undefined)?.freeThresholdCents), defaultMad: centsToMad((x['supply.shipping'] as Shipping | undefined)?.defaultFeeCents) ?? null })}
                    toEntries={(v) => ({ 'supply.shipping': { freeThresholdCents: madToCents(v.freeMad) ?? 0, defaultFeeCents: madToCents(v.defaultMad ?? null) } })}
                  >
                    <ProFormDigit name="freeMad" label="Livraison offerte dès (MAD)" min={0} fieldProps={{ precision: 2 }} tooltip="0 : jamais offerte. Calculé après remise." rules={[{ required: true }]} />
                    <ProFormDigit name="defaultMad" label="Frais pour une ville non listée (MAD)" min={0} fieldProps={{ precision: 2 }} tooltip="Vide : les villes non listées sont refusées." />
                  </SettingForm>
                </ProCard>
                <ProCard title="Vendeur (reçus, devis, mentions)" variant="outlined" style={{ marginBottom: 16 }}>
                  <SettingForm
                    name="vendeur"
                    s={s}
                    success={SAVED}
                    toForm={(x) => ({ ...(x['supply.seller'] as Seller | undefined) })}
                    toEntries={(v) => ({ 'supply.seller': { name: v.name, legalMentions: v.legalMentions ?? '', contactEmail: v.contactEmail ?? '', contactPhone: v.contactPhone ?? '' } })}
                  >
                    <ProFormText name="name" label="Raison sociale affichée" rules={[{ required: true, min: 2, max: 120 }]} />
                    <ProFormTextArea name="legalMentions" label="Mentions légales et fiscales" tooltip="Laisser vide (recommandé) : mentions reprises de Paramètres › Société et contact (forme, capital, RC, ICE et IF s’ils sont renseignés, siège)." placeholder="Vide = identité de la société (Paramètres › Société et contact)" fieldProps={{ rows: 3, maxLength: 500, showCount: true }} />
                    <ProFormText name="contactEmail" label="Email du service client" placeholder="Vide = e-mail de contact de la société" rules={[{ type: 'email', message: 'Email invalide.' }, { max: 200 }]} />
                    <ProFormText name="contactPhone" label="Téléphone du service client" placeholder="Vide = téléphone de la société" rules={[{ max: 40 }]} />
                  </SettingForm>
                </ProCard>
                <ProCard title="TVA (prix saisis TTC)" variant="outlined" style={{ marginBottom: 16 }}>
                  <SettingForm
                    name="tva"
                    s={s}
                    success={SAVED}
                    toForm={(x) => ({ ...(x['supply.vat'] as object | undefined) })}
                    toEntries={(v) => ({ 'supply.vat': { defaultRateBp: v.defaultRateBp, shippingRateBp: v.shippingRateBp } })}
                  >
                    <ProFormSelect name="defaultRateBp" label="Taux des nouveaux produits" options={VAT_OPTIONS} tooltip="20 % sur tous les produits (décision du 18/12, comme allmedicaldental). Modifiable produit par produit." rules={[{ required: true }]} />
                    <ProFormSelect name="shippingRateBp" label="Taux appliqué aux frais de livraison" options={VAT_OPTIONS} rules={[{ required: true }]} />
                  </SettingForm>
                </ProCard>
                <ProCard title="Paiement et devis" variant="outlined">
                  <SettingForm
                    name="paiement"
                    s={s}
                    success={SAVED}
                    toForm={(x) => ({ ...(x['supply.checkout'] as Checkout | undefined) })}
                    toEntries={(v) => ({ 'supply.checkout': { cod: !!v.cod, cmi: !!v.cmi, quoteValidityDays: v.quoteValidityDays } })}
                  >
                    <ProFormSwitch name="cod" label="Paiement à la livraison" />
                    <ProFormSwitch name="cmi" label="Carte bancaire (CMI)" />
                    <ProFormDigit name="quoteValidityDays" label="Validité des devis (jours)" min={1} max={90} rules={[{ required: true }]} />
                  </SettingForm>
                </ProCard>
              </>
            )}
          </QueryState>
        </Col>
      </Row>
    </PageContainer>
  );
}
