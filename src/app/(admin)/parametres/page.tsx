'use client';

import { ProForm, ProFormDigit, ProFormList, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { useQuery } from '@tanstack/react-query';
import { Card, Col, Row, Tabs, Typography } from 'antd';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { LEAD_RUBRICS } from '@/lib/labels';
import { StockageTab } from '@/components/ops/stockage-tab';
import { SettingForm, type Settings } from '@/components/settings/setting-form';
import { DemarchesTab } from '@/components/settings/demarches-tab';
import { SocieteTab } from '@/components/settings/societe-tab';

const DAYS: [string, string][] = [['1', 'Lundi'], ['2', 'Mardi'], ['3', 'Mercredi'], ['4', 'Jeudi'], ['5', 'Vendredi'], ['6', 'Samedi'], ['7', 'Dimanche']];

type Hours = { days: Record<string, [number, number]>; holidays: string[]; timeZone: string };
type ResponseHours = Hours & { targetMinutes: number };
/** Heures ouvrées ↔ champs du formulaire : un interrupteur et deux heures par jour, un jour férié par ligne. */
const hoursToForm = (h: Hours) => ({
  ...Object.fromEntries(DAYS.flatMap(([d]) => [[`open_${d}`, !!h.days[d]], [`from_${d}`, h.days[d]?.[0] ?? 9], [`to_${d}`, h.days[d]?.[1] ?? 18]])),
  holidays: h.holidays.join('\n'),
});
const hoursOf = (v: Record<string, unknown>) => ({
  days: Object.fromEntries(DAYS.filter(([d]) => v[`open_${d}`]).map(([d]) => [d, [Number(v[`from_${d}`]), Number(v[`to_${d}`])]])),
  holidays: String(v.holidays ?? '').split(/\s+/).map((x) => x.trim()).filter(Boolean),
});

function Section({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <Card title={title} style={{ marginBottom: 16 }}>
      {help && <Typography.Paragraph type="secondary">{help}</Typography.Paragraph>}
      {children}
    </Card>
  );
}

function CreditsTab({ s }: { s: Settings }) {
  return (
    <>
      <Section title="Crédits offerts et coûts">
        <SettingForm
          name="credits"
          s={s}
          toForm={(x) => ({ welcome: x['credits.welcome'], sponsor: x['credits.referral.sponsor'], referee: x['credits.referral.referee'], cvUnlock: (x['credits.costs'] as { cvUnlock: number }).cvUnlock })}
          toEntries={(v) => ({ 'credits.welcome': v.welcome, 'credits.referral.sponsor': v.sponsor, 'credits.referral.referee': v.referee, 'credits.costs': { cvUnlock: v.cvUnlock } })}
          layout="horizontal"
          labelCol={{ span: 10 }}
        >
          <ProFormDigit name="welcome" label="Crédits de bienvenue" min={0} max={1000} />
          <ProFormDigit name="sponsor" label="Parrainage : crédits du parrain" min={0} max={1000} />
          <ProFormDigit name="referee" label="Parrainage : crédits du filleul" min={0} max={1000} />
          <ProFormDigit name="cvUnlock" label="Coût d’un CV (crédits)" min={0} max={100} />
        </SettingForm>
      </Section>
      <Section title="Packs de crédits" help="Prix en MAD TTC. Prix renseigné : le pack s’achète par carte (CMI) dans l’espace du client, crédité automatiquement. Prix 0 : demande à l’équipe, payée par virement puis créditée à la main (page Crédits).">
        <SettingForm name="packs" s={s} toForm={(x) => ({ packs: x['credits.packs'] })} toEntries={(v) => ({ 'credits.packs': v.packs ?? [] })} labels={{ packs: 'Packs de crédits' }}>
          <ProFormList name="packs" max={10} creatorButtonProps={{ creatorButtonText: 'Ajouter un pack' }}>
            <ProForm.Group>
              <ProFormText name="key" label="Identifiant" rules={[{ required: true, pattern: /^[a-z0-9_]{2,30}$/, message: 'Minuscules, chiffres et _' }]} width="sm" />
              <ProFormText name="label" label="Nom" rules={[{ required: true, min: 2, max: 60 }]} width="sm" />
              <ProFormDigit name="credits" label="Crédits" min={1} max={10000} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priceMad" label="Prix (MAD)" min={0} rules={[{ required: true }]} width="xs" />
            </ProForm.Group>
          </ProFormList>
        </SettingForm>
      </Section>
    </>
  );
}

/** Paiements en ligne (CMI) : « À la une » vendu aux annonceurs et formations Academy. */
function OnlinePaymentsTab({ s }: { s: Settings }) {
  return (
    <>
      <Section
        title="Formules « À la une » vendues en ligne"
        help="L’annonceur choisit une formule dans « Mes annonces » et paie par carte ; la mise en avant « Sponsorisée » démarre à l’accord de la banque (ou à la fin de la période déjà achetée). Prix 0 = formule non proposée."
      >
        <SettingForm name="offres" s={s} toForm={(x) => ({ offers: x['promotions.offers'] })} toEntries={(v) => ({ 'promotions.offers': v.offers ?? [] })} labels={{ offers: 'Formules « À la une »' }}>
          <ProFormList name="offers" max={6} creatorButtonProps={{ creatorButtonText: 'Ajouter une formule' }}>
            <ProForm.Group>
              <ProFormText name="key" label="Identifiant" rules={[{ required: true, pattern: /^[a-z0-9_]{2,30}$/, message: 'Minuscules, chiffres et _' }]} width="sm" />
              <ProFormText name="label" label="Nom affiché" rules={[{ required: true, min: 2, max: 60 }]} width="sm" />
              <ProFormDigit name="days" label="Durée (jours)" min={1} max={90} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priceMad" label="Prix (MAD TTC)" min={0} max={100000} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priority" label="Priorité (1 à 10)" min={1} max={10} rules={[{ required: true }]} width="xs" tooltip="Poids dans la rotation de l’encart « À la une »." />
            </ProForm.Group>
          </ProFormList>
        </SettingForm>
      </Section>
      <Section title="Paiement par carte (CMI)" help="Un paiement commencé mais non terminé (page de la banque fermée) est annulé après ce délai : la place, la commande ou la mise en avant est libérée.">
        <SettingForm name="cmi" s={s} toForm={(x) => ({ expiry: x['payments.expiryMinutes'] })} toEntries={(v) => ({ 'payments.expiryMinutes': v.expiry })}>
          <ProFormDigit name="expiry" label="Validité d’un paiement en attente (minutes)" min={10} max={1440} rules={[{ required: true }]} width="sm" />
        </SettingForm>
      </Section>
      <Section title="Formations payantes" help="Paiement par carte sur Wisal : la place est réservée pendant le paiement et confirmée à l’accord de la banque. Désactivé : le participant règle directement l’organisateur.">
        <SettingForm name="formations" s={s} toForm={(x) => ({ ...(x['academy.payments'] as object) })} toEntries={(v) => ({ 'academy.payments': { online: !!v.online, waitlistPayHours: v.waitlistPayHours } })}>
          <ProFormSwitch name="online" label="Encaisser les formations payantes par carte sur Wisal" />
          <ProFormDigit name="waitlistPayHours" label="Délai de paiement après une place libérée (heures)" min={2} max={168} />
        </SettingForm>
      </Section>
    </>
  );
}

function ListingsTab({ s }: { s: Settings }) {
  return (
    <>
      <Section title="Annonces et structures">
        <SettingForm
          name="annonces"
          s={s}
          toForm={(x) => ({ mode: x['listings.defaultContactMode'], autoPublish: x['organizations.autoPublishAfterApproval'], mfa: x['security.staffMfaRequired'] })}
          toEntries={(v) => ({ 'listings.defaultContactMode': v.mode, 'organizations.autoPublishAfterApproval': v.autoPublish, 'security.staffMfaRequired': v.mfa })}
        >
          <ProFormSelect name="mode" allowClear={false} label="Mode de contact des nouvelles annonces" options={[{ value: 'wisal', label: 'Via l’équipe Wisal (lead dans le CRM)' }, { value: 'direct', label: 'Direct : téléphone de l’annonceur visible' }]} />
          <ProFormSwitch name="autoPublish" label="Publier automatiquement les annonces d’une structure validée" />
          <ProFormSwitch name="mfa" label="Double authentification obligatoire pour l’équipe (fortement recommandé)" />
        </SettingForm>
      </Section>
      <Section title="Encart « À la une »" help="Nombre d’annonces mises en avant affichées en même temps dans l’encart des listes (0 = encart masqué). Au-delà, elles passent à tour de rôle.">
        <SettingForm name="encart" s={s} toForm={(x) => ({ max: x['promotions.maxFeatured'] })} toEntries={(v) => ({ 'promotions.maxFeatured': v.max })}>
          <ProFormDigit name="max" label="Annonces « À la une » affichées" min={0} max={3} rules={[{ required: true }]} width="xs" />
        </SettingForm>
      </Section>
      <Section
        title="Conditions d’utilisation"
        help="Version définitive « v1 » depuis le 21/12/2026 (textes validés par le client). Les comptes créés par l’équipe acceptent les conditions et la politique de confidentialité à leur première connexion. Changez la version (par exemple « v2 ») après une modification importante de ces textes : chaque client devra les accepter à nouveau à sa prochaine visite de son espace. Une simple correction de forme ne demande pas de changer la version."
      >
        <SettingForm name="conditions" s={s} toForm={(x) => ({ version: x['legal.termsVersion'] })} toEntries={(v) => ({ 'legal.termsVersion': v.version })}>
          <ProFormText name="version" label="Version à faire accepter" width="sm" rules={[{ required: true, pattern: /^[A-Za-z0-9._-]{1,20}$/, message: 'Lettres, chiffres, point ou tiret (20 caractères au plus)' }]} />
        </SettingForm>
      </Section>
    </>
  );
}

function CrmTab({ s }: { s: Settings }) {
  const sla = s['leads.slaMinutes'] as Record<string, number>;
  // Absent d'une API antérieure au 22/12/2026 : section masquée
  const rh = s['leads.responseHours'] !== undefined;
  return (
    <>
      <Section title="Délai de premier contact par rubrique" help="Alerte interne, en minutes ouvrées : au-delà, la demande est signalée en retard et l’équipe est alertée. Le délai promis au client se règle plus bas : gardez l’alerte plus courte que lui.">
        <SettingForm name="delais" s={s} toForm={(x) => ({ ...(x['leads.slaMinutes'] as object) })} toEntries={(v) => ({ 'leads.slaMinutes': Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number')) })}>
          <Row gutter={16}>
            {Object.entries(LEAD_RUBRICS).map(([k, label]) => (
              <Col key={k} xs={12} md={6}>
                {/* admin-21 : champ vide = délai par défaut de l'API (240 min), dit explicitement */}
                <ProFormDigit name={k} label={k === 'account' ? 'Compte (crédits, aide)' : label} min={5} max={10080} placeholder="240 (par défaut)" tooltip={sla[k] === undefined ? 'Non réglé : 240 minutes ouvrées par défaut.' : undefined} />
              </Col>
            ))}
          </Row>
        </SettingForm>
      </Section>
      <Section title="Heures ouvrées de l’équipe (heure du Maroc)" help="Servent au calcul des délais de rappel (7 j/7, 9 h – 19 h par défaut). Jour non coché = fermé. Les jours fériés suspendent le décompte. Les horaires affichés aux visiteurs se règlent dans « Société et contact ».">
        <SettingForm
          name="heures"
          s={s}
          toForm={(x) => hoursToForm(x['leads.businessHours'] as Hours)}
          toEntries={(v, x) => ({ 'leads.businessHours': { ...hoursOf(v), timeZone: (x['leads.businessHours'] as Hours).timeZone } })}
        >
          {DAYS.map(([d, label]) => (
            <ProForm.Group key={d}>
              <ProFormSwitch name={`open_${d}`} label={label} />
              <ProFormDigit name={`from_${d}`} label="De (h)" min={0} max={24} width="xs" />
              <ProFormDigit name={`to_${d}`} label="À (h)" min={0} max={24} width="xs" />
            </ProForm.Group>
          ))}
          <ProFormTextArea name="holidays" label="Jours fériés (un par ligne, AAAA-MM-JJ)" fieldProps={{ rows: 6 }} rules={[{ pattern: /^(\s*\d{4}-\d{2}-\d{2}\s*)*$/, message: 'Format AAAA-MM-JJ, un par ligne.' }]} />
        </SettingForm>
      </Section>
      {rh && <ResponseHoursSection s={s} />}
      {/* Absent d'une API antérieure au lot B5 : section masquée */}
      {s['leads.duplicateWindowHours'] !== undefined && (
        <Section title="Demandes envoyées en double" help="Quand la même personne renvoie exactement la même demande dans ce délai, elle est ajoutée à l’historique de la première, sans créer un second dossier. Le commercial est prévenu.">
          <SettingForm name="doublons" s={s} toForm={(x) => ({ duplicateWindowHours: x['leads.duplicateWindowHours'] })} toEntries={(v) => ({ 'leads.duplicateWindowHours': v.duplicateWindowHours })}>
            <ProFormDigit name="duplicateWindowHours" label="Regrouper les demandes identiques pendant (heures)" min={0} max={720} fieldProps={{ precision: 0 }} rules={[{ required: true }]} width="xs" extra="24 par défaut, 720 (30 jours) au plus. 0 : chaque envoi crée une nouvelle demande." />
          </SettingForm>
        </Section>
      )}
    </>
  );
}

/** Délai de rappel promis (réglage `leads.responseHours`) : textes du site, date limite donnée au client et mesure. */
function ResponseHoursSection({ s }: { s: Settings }) {
  return (
    <Section
      title="Délai de rappel promis aux clients"
      help="Une seule règle pour tout : le site, les e-mails et les pages l’annoncent (« sous 2 h, 7 j/7 de 9 h à 19 h »), chaque client lit la date limite de son rappel, et les statistiques la mesurent. Un changement se voit aussitôt partout et recalcule les délais passés. Jour non coché : non compté."
    >
      <SettingForm
        name="premiere-reponse"
        s={s}
        toForm={(x) => ({ ...hoursToForm(x['leads.responseHours'] as Hours), targetMinutes: (x['leads.responseHours'] as ResponseHours).targetMinutes })}
        toEntries={(v, x) => ({ 'leads.responseHours': { ...hoursOf(v), timeZone: (x['leads.responseHours'] as Hours).timeZone, targetMinutes: Number(v.targetMinutes) } })}
      >
        <ProFormDigit name="targetMinutes" label="Délai promis (minutes)" min={5} max={10080} width="sm" rules={[{ required: true }]} tooltip="120 = 2 h, comptées seulement dans les horaires ci-dessous." />
        {DAYS.map(([d, label]) => (
          <ProForm.Group key={d}>
            <ProFormSwitch name={`open_${d}`} label={label} />
            <ProFormDigit name={`from_${d}`} label="De (h)" min={0} max={24} width="xs" />
            <ProFormDigit name={`to_${d}`} label="À (h)" min={0} max={24} width="xs" />
          </ProForm.Group>
        ))}
        <ProFormTextArea name="holidays" label="Jours fériés (un par ligne, AAAA-MM-JJ)" fieldProps={{ rows: 6 }} rules={[{ pattern: /^(\s*\d{4}-\d{2}-\d{2}\s*)*$/, message: 'Format AAAA-MM-JJ, un par ligne.' }]} />
      </SettingForm>
    </Section>
  );
}

type Rates = { credit: { min: number; max: number }; leasing: { min: number; max: number }; maxDebtRatio: number; updatedLabel: string };
const lines = (x: unknown) => String(x ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

function FinanceTab({ s }: { s: Settings }) {
  return (
    <>
      <Section title="Taux indicatifs du simulateur" help="Jamais présentés comme une offre : fourchette à confirmer par le partenaire.">
        <SettingForm
          name="taux"
          s={s}
          toForm={(x) => {
            const r = x['finance.indicativeRates'] as Rates;
            return { cMin: r.credit.min, cMax: r.credit.max, lMin: r.leasing.min, lMax: r.leasing.max, debt: r.maxDebtRatio, label: r.updatedLabel };
          }}
          toEntries={(v) => ({ 'finance.indicativeRates': { credit: { min: v.cMin, max: v.cMax }, leasing: { min: v.lMin, max: v.lMax }, maxDebtRatio: v.debt, updatedLabel: v.label } })}
        >
          <ProForm.Group>
            <ProFormDigit name="cMin" label="Crédit : taux min (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="cMax" label="Crédit : taux max (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="lMin" label="Leasing : taux min (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="lMax" label="Leasing : taux max (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
          </ProForm.Group>
          <ProFormDigit name="debt" label="Taux d’endettement maximum (0,1 à 0,7)" min={0.1} max={0.7} fieldProps={{ step: 0.05 }} />
          <ProFormText name="label" label="Mention affichée" rules={[{ max: 80 }]} />
        </SettingForm>
      </Section>
      <Section title="Pièces à fournir selon la situation">
        <SettingForm
          name="pieces"
          s={s}
          toForm={(x) => Object.fromEntries(['installed', 'installing', 'student'].map((k) => [k, (x['finance.documentsChecklist'] as Record<string, string[]>)[k]?.join('\n')]))}
          toEntries={(v) => ({ 'finance.documentsChecklist': { installed: lines(v.installed), installing: lines(v.installing), student: lines(v.student) } })}
        >
          <ProFormTextArea name="installed" label="Praticien installé (une pièce par ligne)" fieldProps={{ rows: 5 }} />
          <ProFormTextArea name="installing" label="En cours d’installation" fieldProps={{ rows: 5 }} />
          <ProFormTextArea name="student" label="Étudiant" fieldProps={{ rows: 3 }} />
        </SettingForm>
      </Section>
    </>
  );
}

function TransferTab({ s }: { s: Settings }) {
  const fees = s['transfer.feeFormulas'] as { active: string; formulas: { key: string; label: string; fixedFeeMad: number; successFeePercent: number; description: string }[] };
  return (
    <>
      <Section title="Estimation indicative d’un cabinet" help="Fourchette = chiffre d’affaires annuel × multiples, avec bonus d’ancienneté et par fauteuil.">
        <SettingForm name="estimation" s={s} toForm={(x) => ({ ...(x['transfer.valuation'] as object) })} toEntries={(v) => ({ 'transfer.valuation': v })}>
          <ProForm.Group>
            <ProFormDigit name="revenueMultipleLow" label="Multiple bas" min={0} max={5} fieldProps={{ step: 0.05 }} />
            <ProFormDigit name="revenueMultipleHigh" label="Multiple haut" min={0} max={5} fieldProps={{ step: 0.05 }} />
          </ProForm.Group>
          <ProForm.Group>
            <ProFormDigit name="seniorityBonusPerYear" label="Bonus par année d’ancienneté" min={0} max={0.05} fieldProps={{ step: 0.005 }} />
            <ProFormDigit name="seniorityBonusMax" label="Bonus d’ancienneté maximum" min={0} max={0.5} fieldProps={{ step: 0.01 }} />
            <ProFormDigit name="chairBonus" label="Bonus par fauteuil" min={0} max={0.2} fieldProps={{ step: 0.01 }} />
          </ProForm.Group>
        </SettingForm>
      </Section>
      <Section title="Formules d’accompagnement des cessions">
        <SettingForm name="accompagnement" s={s} toForm={(x) => ({ ...(x['transfer.feeFormulas'] as object) })} toEntries={(v) => ({ 'transfer.feeFormulas': { active: v.active, formulas: v.formulas ?? [] } })} labels={{ formulas: 'Formules' }}>
          <ProFormSelect name="active" label="Formule proposée aux cédants" options={fees.formulas.map((f) => ({ value: f.key, label: f.label }))} rules={[{ required: true }]} />
          <ProFormList name="formulas" min={1} creatorButtonProps={{ creatorButtonText: 'Ajouter une formule' }}>
            <ProForm.Group>
              <ProFormText name="key" label="Identifiant" width="sm" rules={[{ required: true, pattern: /^[a-z_]{2,40}$/, message: 'Minuscules et _' }]} />
              <ProFormText name="label" label="Nom" width="sm" rules={[{ required: true, min: 2, max: 80 }]} />
              <ProFormDigit name="fixedFeeMad" label="Forfait (MAD)" min={0} width="xs" />
              <ProFormDigit name="successFeePercent" label="Commission (%)" min={0} max={20} width="xs" />
            </ProForm.Group>
            <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 500, rows: 2 }} />
          </ProFormList>
        </SettingForm>
      </Section>
    </>
  );
}

function CareerTab({ s }: { s: Settings }) {
  return (
    <Section title="Candidatures" help="Si le recruteur n’a pas répondu à une candidature après ce délai, il reçoit une relance (cloche, et e-mail selon le budget d’envoi).">
      <SettingForm name="candidatures" s={s} toForm={(x) => ({ days: x['career.applicationReminderDays'] })} toEntries={(v) => ({ 'career.applicationReminderDays': v.days })}>
        <ProFormDigit name="days" label="Relance d’une candidature sans réponse (jours)" min={1} max={30} rules={[{ required: true }]} width="xs" />
      </SettingForm>
    </Section>
  );
}

type GeoProviders = { mode: 'auto' | 'google' | 'selfhosted'; thresholdPct: number; caps: Record<'dynamic_maps' | 'autocomplete_requests' | 'place_details_essentials' | 'geocoding', number> };
const GEO_CAPS: [keyof GeoProviders['caps'], string][] = [
  ['dynamic_maps', 'Cartes affichées (Maps JavaScript)'],
  ['autocomplete_requests', 'Suggestions d’adresses (Places)'],
  ['place_details_essentials', 'Détails d’un lieu (Places)'],
  ['geocoding', 'Géocodage'],
];

/** Décision du 17/12 : Google d'abord, bascule sur la carte Wisal à {seuil} % du quota gratuit mensuel. */
function MapsTab({ s }: { s: Settings }) {
  return (
    <Section title="Cartes et adresses" help="Automatique : Google tant que l’usage du mois reste sous le seuil, puis carte et recherche d’adresses Wisal jusqu’au mois suivant (alerte e-mail à l’équipe). Quotas = parts gratuites mensuelles de Google.">
      <SettingForm
        name="cartes"
        s={s}
        toForm={(x) => {
          const g = x['geo.providers'] as GeoProviders;
          return { mode: g.mode, thresholdPct: g.thresholdPct, ...g.caps };
        }}
        toEntries={(v) => ({ 'geo.providers': { mode: v.mode, thresholdPct: v.thresholdPct, caps: Object.fromEntries(GEO_CAPS.map(([k]) => [k, v[k]])) } })}
      >
        <ProFormSelect name="mode" label="Fournisseur" width="md" rules={[{ required: true }]} options={[{ value: 'auto', label: 'Automatique (Google puis carte Wisal)' }, { value: 'google', label: 'Toujours Google' }, { value: 'selfhosted', label: 'Toujours la carte Wisal' }]} />
        <ProFormDigit name="thresholdPct" label="Seuil de bascule (% du quota gratuit)" min={10} max={100} width="xs" rules={[{ required: true }]} />
        <Row gutter={16}>
          {GEO_CAPS.map(([k, label]) => (
            <Col key={k} xs={24} md={12}>
              <ProFormDigit name={k} label={`${label} : quota mensuel`} min={0} max={10_000_000} rules={[{ required: true }]} />
            </Col>
          ))}
        </Row>
      </SettingForm>
    </Section>
  );
}

/** Conservation du journal des e-mails (tech-07, CORRECTIFS-A) : affiché quand l'API expose le réglage. */
function EmailsTab({ s }: { s: Settings }) {
  return (
    <Section title="Journal des e-mails" help="Au-delà de cette durée, les lignes du journal (destinataire, objet, statut) sont supprimées automatiquement (loi 09-08 : ne garder que le nécessaire).">
      <SettingForm name="journal-emails" s={s} toForm={(x) => ({ months: x['emails.retentionMonths'] })} toEntries={(v) => ({ 'emails.retentionMonths': v.months })}>
        <ProFormDigit name="months" label="Durée de conservation (mois)" min={1} max={120} rules={[{ required: true }]} width="xs" />
      </SettingForm>
    </Section>
  );
}

function EquipTab({ s }: { s: Settings }) {
  return (
    <Section title="Prix du catalogue d’équipement">
      <SettingForm name="prix-equipement" s={s} toForm={(x) => ({ ...(x['equip.pricing'] as object), amd: (x['equip.allMedicalDental'] as { enabled: boolean }).enabled })} toEntries={(v) => ({ 'equip.pricing': { globalCoefficient: v.globalCoefficient, roundTo: v.roundTo }, 'equip.allMedicalDental': { enabled: !!v.amd } })}>
        <ProFormDigit name="globalCoefficient" label="Coefficient général (marge ou remise)" min={0.1} max={10} fieldProps={{ step: 0.05 }} />
        <ProFormDigit name="roundTo" label="Arrondir les prix à (MAD)" min={1} max={10000} />
        <ProFormSwitch name="amd" label="Afficher le catalogue All Medical Dental" />
      </SettingForm>
    </Section>
  );
}

/** Réglages de la plateforme, par thème. Chaque modification est validée et journalisée par l'API. */
export default function SettingsPage() {
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/api/admin/settings') });
  const s = q.data;
  return (
    <PageContainer title="Paramètres">
      <QueryState isPending={q.isPending} error={q.error}>
        {s && (
          <Tabs
            items={[
              ...(s['company.identity'] !== undefined ? [{ key: 'societe', label: 'Société et contact', children: <SocieteTab s={s} /> }] : []),
              { key: 'crm', label: 'CRM et délais', children: <CrmTab s={s} /> },
              { key: 'credits', label: 'Crédits', children: <CreditsTab s={s} /> },
              { key: 'paiements', label: 'Paiements en ligne', children: <OnlinePaymentsTab s={s} /> },
              { key: 'listings', label: 'Annonces et sécurité', children: <ListingsTab s={s} /> },
              { key: 'finance', label: 'Financement', children: <FinanceTab s={s} /> },
              { key: 'transfer', label: 'Cession de cabinets', children: <TransferTab s={s} /> },
              ...(s['projects.formalities'] !== undefined ? [{ key: 'demarches', label: 'Projets de cabinet', children: <DemarchesTab s={s} /> }] : []),
              { key: 'equip', label: 'Équipement', children: <EquipTab s={s} /> },
              { key: 'career', label: 'Emploi', children: <CareerTab s={s} /> },
              { key: 'cartes', label: 'Cartes', children: <MapsTab s={s} /> },
              ...(s['emails.retentionMonths'] !== undefined ? [{ key: 'emails', label: 'E-mails', children: <EmailsTab s={s} /> }] : []),
              ...(s['storage.limits'] !== undefined ? [{ key: 'stockage', label: 'Stockage', children: <StockageTab s={s} /> }] : []),
            ]}
          />
        )}
      </QueryState>
    </PageContainer>
  );
}
