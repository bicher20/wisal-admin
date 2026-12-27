'use client';

import Link from 'next/link';
import { ProForm, ProFormCheckbox, ProFormDatePicker, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Col, Collapse, Descriptions, Divider, Form, Image, Input, Row, Space, Tabs, Tag, Typography, Upload } from 'antd';
import { hasUnconfirmedPin, LocationPicker } from '@/components/geo/location-picker';
import { useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { ImageOrigin, isRealPhoto, ORIGIN_HELP, type Origin } from '@/components/image-origin';
import { api, ApiError, explain } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { immoPriceProblem, listingChanges, listingProblem, refusedClears, RUBRIC_SPECS, publicUrl, toApiData, type FieldSpec, type ListingRubric, type RubricSpec } from '@/lib/content-fields';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { LISTING_STATUS } from '@/lib/labels';
import { TagSelect } from '@/components/tags/tag-select';
import { History, OwnerSelect, trashDuration, TrashTag, useTrashConfirm, useSeenBeforePublish, useTrashDays, type Owner } from './shared';
import { useRubricLists } from './use-taxonomy';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';
import type { LeadDetail } from '@/lib/types';

export type ContentListing = {
  id: string;
  /** En attente d'une décision de l'équipe (écran « Annonces à attribuer ») ; absents des API antérieures. */
  heldAt?: string | null;
  heldOrganizationId?: string | null;
  heldOrganizationName?: string | null;
  slug: string;
  rubric: ListingRubric;
  status: string;
  transaction: string;
  category: string;
  title: string;
  description: string;
  city: string;
  district: string | null;
  addressPrivate: string | null;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  price: number | null;
  priceUnit: string | null;
  surfaceM2: number | null;
  details: Record<string, unknown>;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  organizationId: string | null;
  organizationName: string | null;
  photos: number;
  rejectionReason: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  updatedAt: string;
  createdAt: string;
  viewsCount: number;
  contactsCount: number;
  trashId: string | null;
};
type Detail = ContentListing & {
  photoItems: { id: string; large: string; small: string; origine?: Origin }[];
  trash: { id: string; deletedAt: string; purgeAfter: string; previousStatus: string; reason: string | null } | null;
  impact: { photos: number; favorites: number; applications: number; accessRequests: number; promotions: number; paidOrders: number };
  tags: { slug: string; label: string; facet: string }[];
};

const opts = (m?: Record<string, string>) => Object.entries(m ?? {}).map(([value, label]) => ({ value, label }));

/** Unité du prix (Immobilier) : revue quand le prix ou la transaction change. */
const PRICE_UNIT_RULE = ({ getFieldsValue }: { getFieldsValue: (all: true) => object }) => ({
  validator: () => {
    const problem = immoPriceProblem(getFieldsValue(true));
    return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
  },
});

function Field({ f, prefix }: { f: FieldSpec; prefix?: string }) {
  const name = prefix ? [prefix, f.name] : f.name;
  const rules = f.required ? [{ required: true, message: `${f.label} : obligatoire.` }] : [];
  if (f.name === 'priceUnit') return <ProFormSelect name={name} label={f.label} options={opts(f.options)} dependencies={['price', 'transaction']} rules={[PRICE_UNIT_RULE]} tooltip={f.help} allowClear />;
  switch (f.kind) {
    case 'bool':
      return <ProFormSwitch name={name} label={f.label} tooltip={f.help} />;
    case 'int':
      return <ProFormDigit name={name} label={f.label} min={f.min} max={f.max} fieldProps={{ precision: 0, style: { width: '100%' } }} rules={rules} tooltip={f.help} />;
    case 'select':
      return <ProFormSelect name={name} label={f.label} options={opts(f.options)} rules={rules} tooltip={f.help} allowClear={!f.required} />;
    case 'multi':
      return <ProFormSelect name={name} label={f.label} options={opts(f.options)} mode="multiple" tooltip={f.help} />;
    case 'tags':
      return <ProFormSelect name={name} label={f.label} mode="tags" tooltip={f.help} fieldProps={{ tokenSeparators: [','], open: false }} />;
    case 'date':
      return <ProFormDatePicker name={name} label={f.label} fieldProps={{ format: 'DD/MM/YYYY', style: { width: '100%' } }} tooltip={f.help} />;
    case 'textarea':
      return <ProFormTextArea name={name} label={f.label} fieldProps={{ maxLength: f.max, showCount: true, rows: 3 }} tooltip={f.help} />;
    default:
      return <ProFormText name={name} label={f.label} rules={rules} tooltip={f.help} />;
  }
}

/** Champs de la fiche (communs + propres à la rubrique) : utilisés en création comme en modification. */
function ListingFields({ spec, rubric, knownTags = [], draftKey, savedPin }: { spec: RubricSpec; rubric: ListingRubric; knownTags?: { slug: string; label: string; facet: string }[]; draftKey: string; /** Position enregistrée : la carte repart d'elle quand elle change (enregistrement). */ savedPin?: string }) {
  const lists = useRubricLists(rubric, spec);
  return (
    <>
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <ProFormSelect name="transaction" label={spec.transactionLabel} options={opts(lists.transactions)} rules={[{ required: true, message: 'Obligatoire.' }]} />
        </Col>
        <Col xs={24} md={12}>
          <ProFormSelect name="category" label={spec.categoryLabel} options={opts(lists.categories)} rules={[{ required: true, message: 'Obligatoire.' }]} />
        </Col>
      </Row>
      <ProFormText name="title" label="Titre" rules={[{ required: true, min: 10, max: 120, message: 'Entre 10 et 120 caractères.' }]} fieldProps={{ showCount: true, maxLength: 120 }} />
      <ProFormTextArea name="description" label="Description" rules={[{ required: true, min: spec.descriptionMin, message: `${spec.descriptionMin} caractères au moins.` }, { max: spec.descriptionMax, message: `${spec.descriptionMax} caractères au plus.` }]} fieldProps={{ rows: 6, showCount: true, maxLength: spec.descriptionMax }} />
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <ProFormText name="city" label="Ville" rules={[{ required: true, min: 2, max: 80 }]} />
        </Col>
        <Col xs={24} md={12}>
          <ProFormText name="district" label="Quartier" rules={[{ min: 2, max: 80, message: 'Entre 2 et 80 caractères.' }]} />
        </Col>
      </Row>
      <Row gutter={12}>
        {spec.core.map((f) => (
          <Col key={f.name} xs={24} md={8}>
            <Field f={f} />
          </Col>
        ))}
      </Row>
      <Divider titlePlacement="start">Détails</Divider>
      <Row gutter={12}>
        {spec.details.map((f) => (
          <Col key={f.name} xs={24} md={f.kind === 'textarea' || f.kind === 'multi' || f.kind === 'tags' ? 24 : 12}>
            <Field f={f} prefix="details" />
          </Col>
        ))}
      </Row>
      {rubric === 'career' && (
        <ProForm.Item name="tags" label="Tags (compétences, spécialités)" tooltip="Vocabulaire commun géré dans Contenus > Tags ; les spécialités cochées ci-dessus sont ajoutées automatiquement.">
          <TagSelect target="listing" known={knownTags} data-testid="listing-tags" />
        </ProForm.Item>
      )}
      {spec.location && (
        <>
          <Divider titlePlacement="start">Adresse et position</Divider>
          <ProFormText name="addressPrivate" label="Adresse exacte (jamais publiée)" rules={[{ max: 300 }]} />
          {['lat', 'lng', 'placeId', 'locationConfirmed'].map((n) => (
            <ProForm.Item key={n} name={n} hidden noStyle>
              <input type="hidden" />
            </ProForm.Item>
          ))}
          <ProForm.Item noStyle shouldUpdate>
            {(form) => (
              <ProForm.Item label="Position sur la carte" tooltip="Même règle que sur le site : seule une position confirmée est enregistrée (avec le place_id Google, jamais les coordonnées Google).">
                <LocationPicker
                  key={savedPin}
                  draftKey={draftKey}
                  city={form.getFieldValue('city') as string | undefined}
                  value={{ lat: form.getFieldValue('lat') as number | undefined, lng: form.getFieldValue('lng') as number | undefined, placeId: form.getFieldValue('placeId') as string | undefined, locationConfirmed: form.getFieldValue('locationConfirmed') as boolean | undefined }}
                  onChange={(v) => form.setFieldsValue(v)}
                />
              </ProForm.Item>
            )}
          </ProForm.Item>
          <Collapse
            size="small"
            items={[
              {
                key: 'manuel',
                label: 'Saisie manuelle des coordonnées (secours si la carte est indisponible)',
                children: (
                  <>
                    <Row gutter={12}>
                      <Col xs={12}>
                        <ProFormDigit name="lat" label="Latitude" min={20} max={36.5} fieldProps={{ precision: 6, step: 0.0001, style: { width: '100%' } }} />
                      </Col>
                      <Col xs={12}>
                        <ProFormDigit name="lng" label="Longitude" min={-17.5} max={-0.9} fieldProps={{ precision: 6, step: 0.0001, style: { width: '100%' } }} />
                      </Col>
                    </Row>
                    <ProFormCheckbox name="locationConfirmed">Position vérifiée avec l’annonceur (obligatoire pour enregistrer des coordonnées nouvelles ou modifiées)</ProFormCheckbox>
                  </>
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}

/** Une position se garde ou se remplace en entier : jamais la latitude de l'un avec la longitude de l'autre. */
const POSITION = { 'Position sur la carte': ['lat', 'lng', 'placeId', 'locationConfirmed'] };

/** Valeurs initiales du formulaire à partir de la fiche de l'API. */
function initialValues(l: Detail) {
  return {
    transaction: l.transaction,
    category: l.category,
    title: l.title,
    description: l.description,
    city: l.city,
    district: l.district ?? undefined,
    price: l.price ?? undefined,
    priceUnit: l.priceUnit ?? undefined,
    surfaceM2: l.surfaceM2 ?? undefined,
    addressPrivate: l.addressPrivate ?? undefined,
    lat: l.lat ?? undefined,
    lng: l.lng ?? undefined,
    placeId: l.placeId ?? undefined,
    locationConfirmed: l.lat !== null && l.lng !== null,
    details: l.details,
    tags: l.tags.map((t) => t.slug),
  };
}

/** Choix « en son nom » : envoyé `null` (une absence ferait choisir l'API). */
const OWN_NAME = 'self';

/** Corps de la création. « En son nom » part à `null` ; sans choix, rien ne part et l'API décide ou demande. */
export const creationBody = (rubric: ListingRubric, v: Record<string, unknown>) => ({ rubric, ownerId: v.ownerId, organizationId: v.organizationId === OWN_NAME ? null : (v.organizationId ?? undefined), data: toApiData(RUBRIC_SPECS[rubric], v) });

/** Ce qu'une demande de cession dit déjà : son auteur, et au nom de qui il cède. */
type FromLead = { reference: string; owner: Owner; city?: string; choice?: string; /** Structure demandée que cette personne n'administre plus. */ gone?: string; /** Cessions créées pour cette personne depuis sa demande ; null : non vérifié. */ existing: ContentListing[] | null };

/** Une cession n'est au nom d'une structure que si la personne en est responsable aujourd'hui : un simple membre n'engage pas la structure. */
const manages = (o: Owner['organizations'][number]) => ['owner', 'admin'].includes(o.role);
async function readLead(id: string): Promise<FromLead> {
  const l = await api<LeadDetail>(`/api/admin/crm/leads/${id}`);
  const who = l.requester;
  if (!who?.id) throw new ApiError(400, 'NO_ACCOUNT', 'Cette demande vient d’une personne sans compte : choisissez le compte vous-même.');
  const owner = (await api<{ items: Owner[] }>('/api/admin/content/owners', { query: { q: who.id } })).items.find((o) => o.id === who.id);
  if (!owner) throw new ApiError(404, 'NO_ACCOUNT', 'Le compte de cette demande est introuvable : choisissez-le vous-même.');
  const { onBehalfOf, organizationId, organizationName } = l.data as { onBehalfOf?: string; organizationId?: string; organizationName?: string };
  // L'annonce ne garde pas sa demande : seules les cessions du même compte, créées après elle, peuvent en venir
  const existing = await api<{ items: ContentListing[] }>('/api/admin/content/listings', { query: { rubric: 'transfer', ownerId: who.id, trash: 'include', limit: 50 } }).then(
    (r) => r.items.filter((x) => new Date(x.createdAt) >= new Date(l.createdAt)),
    () => null,
  );
  const base = { reference: l.reference, owner, city: l.city ?? undefined, existing };
  if (onBehalfOf === 'self') return { ...base, choice: OWN_NAME };
  if (onBehalfOf !== 'organization') return base;
  return owner.organizations.some((o) => o.id === organizationId && manages(o)) ? { ...base, choice: organizationId } : { ...base, gone: organizationName ?? 'cette structure' };
}

/** Création d'une annonce au nom d'un utilisateur ; `leadId` : cession créée d'après la demande de la personne. */
export function ListingCreate({ rubric, leadId, onCreated }: { rubric: ListingRubric; leadId?: string; onCreated: (id: string) => void }) {
  const lead = useQuery({ queryKey: ['creation-lead', leadId], enabled: !!leadId, retry: false, staleTime: 0, gcTime: 0, queryFn: () => readLead(leadId!) });
  if (leadId && lead.isPending) return <Typography.Text>Lecture de la demande…</Typography.Text>;
  return (
    <>
      {lead.error && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Demande non reprise" description={explain(lead.error)} />}
      {lead.data && (
        <Alert
          type={lead.data.gone ? 'warning' : 'success'}
          showIcon
          style={{ marginBottom: 16 }}
          title={`D’après la demande ${lead.data.reference}`}
          description={lead.data.gone ? `La personne a demandé à céder au nom de « ${lead.data.gone} », mais elle n’administre plus cette structure. Demandez-lui au nom de qui publier avant de choisir.` : 'Compte et choix « au nom de » repris de la demande. Vérifiez-les avant de créer.'}
        />
      )}
      {lead.data?.existing?.length ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          data-testid="cession-deja-creee"
          title="Une cession existe peut-être déjà pour cette demande"
          description={`Créée(s) pour cette personne depuis sa demande : ${lead.data.existing.map((x) => `« ${x.title} » (${LISTING_STATUS[x.status]?.label ?? x.status}, ${fmtDate(x.createdAt)})`).join(', ')}. Vérifiez avant d’en créer une autre.`}
        />
      ) : null}
      {lead.data?.existing === null && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Cessions déjà créées pour cette personne non vérifiées" description="Regardez dans la liste avant de créer : cette demande a peut-être déjà son annonce." />}
      <CreateForm rubric={rubric} from={lead.data} draftId={leadId ? `creation#${leadId}` : 'creation'} onCreated={onCreated} />
    </>
  );
}

/** Étape 1 : compte et fiche ; les photos viennent ensuite. */
function CreateForm({ rubric, from, draftId, onCreated }: { rubric: ListingRubric; from?: FromLead; draftId: string; onCreated: (id: string) => void }) {
  const spec = RUBRIC_SPECS[rubric];
  const create = useAction(
    async ({ body, problem }: { body: object; problem: string | null }) => {
      if (problem) throw new ApiError(400, 'LISTING_INVALID', `Rien n’a été enregistré. ${problem}`);
      return api<{ id: string }>('/api/admin/content/listings', { body });
    },
    { success: () => (hasUnconfirmedPin(`nouvelle:${rubric}`) ? 'Annonce créée en brouillon, sauf l’épingle : confirmez la position dans la fiche.' : 'Annonce créée en brouillon : ajoutez les photos puis publiez-la.'), onSuccess: (r) => { removeDraft(draftId); onCreated(r.id); } });
  const [owner, setOwner] = useState<Owner | null>(from?.owner ?? null);
  const [form] = Form.useForm();
  const structures = (owner?.organizations ?? []).filter((o) => rubric !== 'transfer' || manages(o));
  /** Jamais une structure absente de la liste, d'où qu'elle vienne. */
  const listed = { validator: async (_: unknown, v?: string) => { if (v && v !== OWN_NAME && !structures.some((o) => o.id === v)) throw new Error('Cette structure n’est plus proposée pour ce compte : choisissez de nouveau.'); } };
  const defaults = rubric === 'immo' ? { details: { dentalSuitable: true } } : rubric === 'career' ? { details: { salaryPeriod: 'month', positions: 1 } } : { details: { priceVisible: false } };
  return (
    <ProForm
      form={form}
      dateFormatter={(d) => d.format('YYYY-MM-DD')}
      submitter={{ searchConfig: { submitText: 'Créer en brouillon' }, resetButtonProps: false }}
      initialValues={{ ...defaults, ...(from ? { ownerId: from.owner.id, organizationId: from.choice, city: from.city } : {}) }}
      onFinish={(v) => saved(create.mutateAsync({ body: creationBody(rubric, v), problem: listingProblem(spec, v) }))}
    >
      <KeepDraft id={draftId} label={from ? `Cession d’après la demande ${from.reference} (à rouvrir depuis cette demande)` : 'Nouvelle annonce'} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={`Au nom de : ${spec.ownerHint}`} description="Le compte choisi devient propriétaire de l’annonce : il la retrouve dans son espace et reçoit les contacts." />
      <ProForm.Item name="ownerId" label="Compte de l’annonceur" rules={[{ required: true, message: 'Choisissez le compte.' }]}>
        <OwnerSelect
          initial={from?.owner}
          onOwner={(o) => {
            // Autre compte : la structure choisie n'est plus la sienne
            form.setFieldValue('organizationId', undefined);
            setOwner(o);
          }}
        />
      </ProForm.Item>
      {owner && (owner.organizations.length > 0 || from?.gone) && (
        <ProFormSelect name="organizationId" label={rubric === 'transfer' ? 'Au nom de' : 'Structure'} rules={rubric === 'transfer' ? [{ required: true, message: 'Dites au nom de qui la cession est publiée : une structure la lirait.' }, listed] : [listed]} options={[...(rubric === 'transfer' ? [{ value: OWN_NAME, label: 'La personne, en son nom' }] : []), ...structures.map((o) => ({ value: o.id, label: `${o.name} (${o.role === 'owner' ? 'propriétaire' : o.role})` }))]} tooltip={rubric === 'transfer' ? 'Une cession au nom de la structure est visible de ses responsables. Une demande de cession dit ce que la personne a choisi.' : 'Par défaut : la structure que le compte administre.'} allowClear />
      )}
      <ListingFields spec={spec} rubric={rubric} draftKey={`nouvelle:${rubric}`} />
    </ProForm>
  );
}

function Photos({ l, onChange }: { l: Detail; onChange: () => void }) {
  const { modal } = App.useApp();
  const upload = useAction(
    (file: File) => {
      const fd = new FormData();
      fd.append('photos', file);
      return api(`/api/admin/content/listings/${l.id}/photos`, { form: fd });
    },
    { success: 'Photo ajoutée', onSuccess: onChange },
  );
  const del = useAction((photoId: string) => api(`/api/admin/content/listings/${l.id}/photos/${photoId}`, { method: 'DELETE' }), { success: 'Photo supprimée', onSuccess: onChange });
  const order = useAction((ids: string[]) => api(`/api/admin/content/listings/${l.id}/photos/order`, { body: { ids } }), { success: 'Ordre enregistré', onSuccess: onChange });
  const move = (i: number, d: -1 | 1) => {
    const ids = l.photoItems.map((p) => p.id);
    [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!];
    order.mutate(ids);
  };
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Typography.Text type="secondary">20 photos au plus ; JPEG, PNG ou WebP (SVG refusé), réencodées par Wisal. La première est la photo principale. {ORIGIN_HELP}</Typography.Text>
      <Upload
        multiple
        accept="image/jpeg,image/png,image/webp"
        showUploadList={false}
        customRequest={({ file, onSuccess, onError }) => void upload.mutateAsync(file as File).then(() => onSuccess?.({}), (e: Error) => onError?.(e))}
      >
        <Button loading={upload.isPending} data-testid="photo-upload">
          Ajouter des photos
        </Button>
      </Upload>
      <Row gutter={[8, 8]}>
        {l.photoItems.map((p, i) => (
          <Col key={p.id} xs={12} md={8}>
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Image src={p.small} alt={`Photo ${i + 1}`} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8 }} preview={{ src: p.large }} />
              <Space size={4} wrap>
                {p.id === l.photoItems.find(isRealPhoto)?.id && <Tag color="blue">Principale</Tag>}
                <Button size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Avancer">
                  ←
                </Button>
                <Button size="small" disabled={i === l.photoItems.length - 1} onClick={() => move(i, 1)} aria-label="Reculer">
                  →
                </Button>
                <Button size="small" danger onClick={() => modal.confirm({ title: 'Supprimer cette photo ?', content: 'Le fichier est supprimé définitivement.', okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(p.id) })}>
                  Supprimer
                </Button>
              </Space>
              <ImageOrigin type="listing" image={p} label={`photo ${i + 1}`} onChange={onChange} />
            </Space>
          </Col>
        ))}
      </Row>
    </Space>
  );
}

function Publication({ l, onChange }: { l: Detail; onChange: () => void }) {
  const { modal } = App.useApp();
  const trashConfirm = useTrashConfirm();
  const trashDays = useTrashDays();
  const [reason, setReason] = useState('');
  const seen = useSeenBeforePublish(['content-listing', l.id], l, `/api/admin/content/listings/${l.id}`);
  const act = useAction(async (v: { action: string; reason?: string }) => {
    if (v.action === 'publish') await seen();
    return api(`/api/admin/content/listings/${l.id}/status`, { body: v });
  }, { success: (r) => `Statut : ${LISTING_STATUS[(r as { status: string }).status]?.label ?? ''}`, onSuccess: onChange });
  const trash = useAction((r?: string) => api(`/api/admin/content/listings/${l.id}`, { method: 'DELETE', body: r ? { reason: r } : {} }), { success: 'Annonce mise à la corbeille', onSuccess: onChange });
  const restore = useAction(() => api(`/api/admin/content/listings/${l.id}/restore`, { body: {} }), { success: 'Annonce restaurée', onSuccess: onChange });
  const i = l.impact;
  const impact = [i.applications && `${i.applications} candidature(s)`, i.accessRequests && `${i.accessRequests} demande(s) d’accès au dossier`, i.favorites && `${i.favorites} favori(s)`, i.promotions && `${i.promotions} mise(s) en avant`].filter(Boolean).join(', ');
  if (l.trash)
    return (
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert type="warning" showIcon title={`Dans la corbeille depuis le ${fmtDateTime(l.trash.deletedAt)}`} description={`Suppression définitive automatique le ${fmtDate(l.trash.purgeAfter)}.${l.trash.reason ? ` Motif : ${l.trash.reason}` : ''} La restauration rétablit le statut « ${LISTING_STATUS[l.trash.previousStatus]?.label ?? l.trash.previousStatus} ».`} />
        <Button type="primary" loading={restore.isPending} onClick={() => restore.mutate()} data-testid="restore">
          Restaurer
        </Button>
      </Space>
    );
  if (l.heldAt) return <Alert type="warning" showIcon title={`À attribuer depuis le ${fmtDateTime(l.heldAt)}`} description="Son auteur a quitté la structure. Tant qu’elle n’est pas attribuée, elle ne se publie pas et ne va pas à la corbeille." action={<Link href="/moderation/a-attribuer">Attribuer</Link>} />;
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
      <Descriptions
        size="small"
        column={1}
        bordered
        items={[
          { key: 's', label: 'Statut', children: <Tag color={LISTING_STATUS[l.status]?.color}>{LISTING_STATUS[l.status]?.label ?? l.status}</Tag> },
          { key: 'p', label: 'Publiée le', children: fmtDateTime(l.publishedAt) },
          { key: 'e', label: 'Expire le', children: fmtDate(l.expiresAt) },
          ...(l.rejectionReason ? [{ key: 'r', label: 'Correction demandée', children: l.rejectionReason }] : []),
          { key: 'v', label: 'Vues / contacts', children: `${l.viewsCount} / ${l.contactsCount}` },
        ]}
      />
      {l.status === 'published' && (
        <a href={publicUrl(l.rubric, l.slug)} target="_blank" rel="noreferrer" data-testid="public-link">
          Voir sur le site
        </a>
      )}
      <Space wrap>
        {l.status !== 'published' && (
          <Button type="primary" loading={act.isPending} onClick={() => act.mutate({ action: 'publish' })} data-testid="publish">
            Publier
          </Button>
        )}
        {['published', 'pending_review', 'expired'].includes(l.status) && (
          <Button loading={act.isPending} onClick={() => modal.confirm({ title: 'Retirer cette annonce du site ?', content: 'Elle repasse en brouillon ; l’annonceur est prévenu et peut la renvoyer.', okText: 'Retirer', cancelText: 'Annuler', onOk: () => act.mutateAsync({ action: 'unpublish' }) })} data-testid="unpublish">
            Retirer du site
          </Button>
        )}
        {l.status !== 'archived' && (
          <Button loading={act.isPending} onClick={() => modal.confirm({ title: 'Archiver cette annonce ?', content: 'Elle n’est plus visible ni modifiable par l’annonceur ; vous pourrez la republier.', okText: 'Archiver', cancelText: 'Annuler', onOk: () => act.mutateAsync({ action: 'archive' }) })}>
            Archiver
          </Button>
        )}
        <Button danger loading={trash.isPending} onClick={() => trashConfirm(l.title, impact ? `Conservé pendant ${trashDuration(trashDays)} : ${impact}.` : null, (r) => trash.mutateAsync(r))} data-testid="trash">
          Mettre à la corbeille
        </Button>
      </Space>
      {!['archived', 'rejected'].includes(l.status) && (
        <Space.Compact style={{ width: '100%' }}>
          <Input placeholder="Ce que l’annonceur doit corriger (envoyé par notification)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          <Button disabled={reason.trim().length < 3} loading={act.isPending} onClick={() => act.mutate({ action: 'request_changes', reason: reason.trim() })}>
            Demander une correction
          </Button>
        </Space.Compact>
      )}
    </Space>
  );
}

/** Avis « modifiée ailleurs », avec les libellés des listes de la rubrique. */
function ListingNotice({ kept, l }: { kept: ReturnType<typeof useKeptForm>; l: Detail }) {
  const spec = RUBRIC_SPECS[l.rubric];
  const lists = useRubricLists(l.rubric, spec);
  return kept.notice({
    transaction: lists.transactions,
    category: lists.categories,
    tags: Object.fromEntries(l.tags.map((t) => [t.slug, t.label])),
    ...Object.fromEntries([...spec.core.map((f) => [f.name, f.options]), ...spec.details.map((f) => [`details.${f.name}`, f.options])]),
  });
}

/** Fiche d'une annonce pour l'équipe : contenu, photos, publication et corbeille, historique. */
export function ListingEditor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const res = useQuery({ queryKey: ['content-listing', id], queryFn: () => api<Detail>(`/api/admin/content/listings/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['content-listing', id] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'listing', id] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<Detail>(`/api/admin/content/listings/${id}`);
      const before = initialValues(now);
      const after = onto(before, () => qc.setQueryData(['content-listing', id], now));
      const data = after ? listingChanges(RUBRIC_SPECS[now.rubric], before, after) : {};
      const pin = hasUnconfirmedPin(`listing:${id}`);
      if (!Object.keys(data).length) {
        if (pin) throw new ApiError(400, 'PIN_NOT_CONFIRMED', 'Rien n’a été enregistré : l’épingle déplacée n’est pas confirmée. Cliquez sur « Confirmer la position », puis enregistrez.');
        return null;
      }
      const problem = listingProblem(RUBRIC_SPECS[now.rubric], after!);
      if (problem) throw new ApiError(400, 'LISTING_INVALID', `Rien n’a été enregistré. ${problem}`);
      try {
        await api(`/api/admin/content/listings/${id}`, { method: 'PATCH', body: { data } });
        return pin ? 'Annonce enregistrée, sauf l’épingle déplacée : confirmez la position, puis enregistrez de nouveau.' : 'Annonce enregistrée';
      } catch (e) {
        const kept = e instanceof ApiError && e.status === 400 && Array.isArray(e.details) ? refusedClears(RUBRIC_SPECS[now.rubric], e.details, data) : [];
        throw kept.length ? new ApiError(400, 'CLEAR_REFUSED', `Rien n’a été enregistré : ${kept.map((l) => `« ${l} »`).join(', ')} ne peut pas être vidé pour cette rubrique. Remettez une valeur, puis enregistrez.`) : e;
      }
    },
    { success: (r) => r ?? NOTHING, onSuccess: refresh },
  );
  const [form] = Form.useForm();
  const kept = useKeptForm(form, id, res.data && initialValues(res.data), {}, POSITION);
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const l = res.data;
  const spec = RUBRIC_SPECS[l.rubric];
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: (
            <>
              <Typography.Paragraph type="secondary">
                Annonceur : <strong>{l.ownerName}</strong> · {l.ownerEmail}
                {l.organizationName ? ` · ${l.organizationName}` : ''} {l.trash && <TrashTag purgeAfter={l.trash.purgeAfter} />}
              </Typography.Paragraph>
              <ListingNotice kept={kept} l={l} />
              <ProForm
                form={form}
                dateFormatter={(d) => d.format('YYYY-MM-DD')}
                initialValues={initialValues(l)}
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                onFinish={(v) => kept.save(edit.mutateAsync(kept.edit(v)))}
              >
                <ListingFields spec={spec} rubric={l.rubric} knownTags={l.tags} draftKey={`listing:${l.id}`} savedPin={`${l.lat},${l.lng}`} />
              </ProForm>
            </>
          ),
        },
        ...(spec.photos ? [{ key: 'photos', label: `Photos (${l.photoItems.length})`, children: <Photos l={l} onChange={refresh} /> }] : []),
        { key: 'publication', label: 'Publication', children: <Publication l={l} onChange={refresh} /> },
        { key: 'historique', label: 'Historique', children: <History targetType="listing" targetId={l.id} /> },
      ]}
    />
  );
}
