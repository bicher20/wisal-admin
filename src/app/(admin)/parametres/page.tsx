'use client';

import { PageContainer, ProForm, ProFormDigit, ProFormList, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Card, Col, Row, Tabs, Typography } from 'antd';
import { QueryState } from '@/components/query-state';
import { api, errorMessage } from '@/lib/api';
import { LEAD_RUBRICS } from '@/lib/labels';
import { StockageTab } from '@/components/ops/stockage-tab';
import { SocieteTab } from '@/components/settings/societe-tab';

type Settings = Record<string, unknown>;
const DAYS: [string, string][] = [['1', 'Lundi'], ['2', 'Mardi'], ['3', 'Mercredi'], ['4', 'Jeudi'], ['5', 'Vendredi'], ['6', 'Samedi'], ['7', 'Dimanche']];

/** Enregistre plusieurs paramètres (une requête par clé : chaque valeur est validée et journalisée par l'API). */
function useSave() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  return async (entries: Record<string, unknown>) => {
    try {
      for (const [key, value] of Object.entries(entries)) await api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } });
      void message.success('Paramètres enregistrés');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      return true;
    } catch (e) {
      void message.error(errorMessage(e));
      return false;
    }
  };
}

function Section({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <Card title={title} style={{ marginBottom: 16 }}>
      {help && <Typography.Paragraph type="secondary">{help}</Typography.Paragraph>}
      {children}
    </Card>
  );
}

const submitter = { searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false as const };

function CreditsTab({ s }: { s: Settings }) {
  const save = useSave();
  return (
    <>
      <Section title="Crédits offerts et coûts">
        <ProForm
          submitter={submitter}
          initialValues={{ welcome: s['credits.welcome'], sponsor: s['credits.referral.sponsor'], referee: s['credits.referral.referee'], cvUnlock: (s['credits.costs'] as { cvUnlock: number }).cvUnlock }}
          onFinish={(v) => save({ 'credits.welcome': v.welcome, 'credits.referral.sponsor': v.sponsor, 'credits.referral.referee': v.referee, 'credits.costs': { cvUnlock: v.cvUnlock } })}
          layout="horizontal"
          labelCol={{ span: 10 }}
        >
          <ProFormDigit name="welcome" label="Crédits de bienvenue" min={0} max={1000} />
          <ProFormDigit name="sponsor" label="Parrainage : crédits du parrain" min={0} max={1000} />
          <ProFormDigit name="referee" label="Parrainage : crédits du filleul" min={0} max={1000} />
          <ProFormDigit name="cvUnlock" label="Coût d’un CV (crédits)" min={0} max={100} />
        </ProForm>
      </Section>
      <Section title="Packs de crédits" help="Prix en MAD TTC. Prix renseigné : le pack s’achète par carte (CMI) dans l’espace du client, crédité automatiquement. Prix 0 : demande à l’équipe, payée par virement puis créditée à la main (page Crédits).">
        <ProForm submitter={submitter} initialValues={{ packs: s['credits.packs'] }} onFinish={(v) => save({ 'credits.packs': v.packs ?? [] })}>
          <ProFormList name="packs" max={10} creatorButtonProps={{ creatorButtonText: 'Ajouter un pack' }}>
            <ProForm.Group>
              <ProFormText name="key" label="Identifiant" rules={[{ required: true, pattern: /^[a-z0-9_]{2,30}$/, message: 'Minuscules, chiffres et _' }]} width="sm" />
              <ProFormText name="label" label="Nom" rules={[{ required: true, min: 2, max: 60 }]} width="sm" />
              <ProFormDigit name="credits" label="Crédits" min={1} max={10000} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priceMad" label="Prix (MAD)" min={0} rules={[{ required: true }]} width="xs" />
            </ProForm.Group>
          </ProFormList>
        </ProForm>
      </Section>
    </>
  );
}

/** Paiements en ligne (CMI) : « À la une » vendu aux annonceurs et formations Academy. */
function OnlinePaymentsTab({ s }: { s: Settings }) {
  const save = useSave();
  const academy = s['academy.payments'] as { online: boolean; waitlistPayHours: number };
  return (
    <>
      <Section
        title="Formules « À la une » vendues en ligne"
        help="L’annonceur choisit une formule dans « Mes annonces » et paie par carte ; la mise en avant « Sponsorisée » démarre à l’accord de la banque (ou à la fin de la période déjà achetée). Prix 0 = formule non proposée."
      >
        <ProForm submitter={submitter} initialValues={{ offers: s['promotions.offers'] }} onFinish={(v) => save({ 'promotions.offers': v.offers ?? [] })}>
          <ProFormList name="offers" max={6} creatorButtonProps={{ creatorButtonText: 'Ajouter une formule' }}>
            <ProForm.Group>
              <ProFormText name="key" label="Identifiant" rules={[{ required: true, pattern: /^[a-z0-9_]{2,30}$/, message: 'Minuscules, chiffres et _' }]} width="sm" />
              <ProFormText name="label" label="Nom affiché" rules={[{ required: true, min: 2, max: 60 }]} width="sm" />
              <ProFormDigit name="days" label="Durée (jours)" min={1} max={90} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priceMad" label="Prix (MAD TTC)" min={0} max={100000} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="priority" label="Priorité (1 à 10)" min={1} max={10} rules={[{ required: true }]} width="xs" tooltip="Poids dans la rotation de l’encart « À la une »." />
            </ProForm.Group>
          </ProFormList>
        </ProForm>
      </Section>
      <Section title="Paiement par carte (CMI)" help="Un paiement commencé mais non terminé (page de la banque fermée) est annulé après ce délai : la place, la commande ou la mise en avant est libérée.">
        <ProForm submitter={submitter} initialValues={{ expiry: s['payments.expiryMinutes'] }} onFinish={(v) => save({ 'payments.expiryMinutes': v.expiry })}>
          <ProFormDigit name="expiry" label="Validité d’un paiement en attente (minutes)" min={10} max={1440} rules={[{ required: true }]} width="sm" />
        </ProForm>
      </Section>
      <Section title="Formations payantes" help="Paiement par carte sur Wisal : la place est réservée pendant le paiement et confirmée à l’accord de la banque. Désactivé : le participant règle directement l’organisateur.">
        <ProForm submitter={submitter} initialValues={academy} onFinish={(v) => save({ 'academy.payments': { online: !!v.online, waitlistPayHours: v.waitlistPayHours } })}>
          <ProFormSwitch name="online" label="Encaisser les formations payantes par carte sur Wisal" />
          <ProFormDigit name="waitlistPayHours" label="Délai de paiement après une place libérée (heures)" min={2} max={168} />
        </ProForm>
      </Section>
    </>
  );
}

function ListingsTab({ s }: { s: Settings }) {
  const save = useSave();
  return (
    <>
      <Section title="Annonces et structures">
        <ProForm
          submitter={submitter}
          initialValues={{ mode: s['listings.defaultContactMode'], autoPublish: s['organizations.autoPublishAfterApproval'], mfa: s['security.staffMfaRequired'] }}
          onFinish={(v) => save({ 'listings.defaultContactMode': v.mode, 'organizations.autoPublishAfterApproval': v.autoPublish, 'security.staffMfaRequired': v.mfa })}
        >
          <ProFormSelect name="mode" label="Mode de contact des nouvelles annonces" options={[{ value: 'wisal', label: 'Via l’équipe Wisal (lead dans le CRM)' }, { value: 'direct', label: 'Direct : téléphone de l’annonceur visible' }]} />
          <ProFormSwitch name="autoPublish" label="Publier automatiquement les annonces d’une structure validée" />
          <ProFormSwitch name="mfa" label="Double authentification obligatoire pour l’équipe (fortement recommandé)" />
        </ProForm>
      </Section>
      <Section title="Encart « À la une »" help="Nombre d’annonces mises en avant affichées en même temps dans l’encart des listes (0 = encart masqué). Au-delà, elles passent à tour de rôle.">
        <ProForm submitter={submitter} initialValues={{ max: s['promotions.maxFeatured'] }} onFinish={(v) => save({ 'promotions.maxFeatured': v.max })}>
          <ProFormDigit name="max" label="Annonces « À la une » affichées" min={0} max={3} rules={[{ required: true }]} width="xs" />
        </ProForm>
      </Section>
      <Section
        title="Conditions d’utilisation"
        help="Version définitive « v1 » depuis le 21/12/2026 (textes validés par le client). Les comptes créés par l’équipe acceptent les conditions et la politique de confidentialité à leur première connexion. Changez la version (par exemple « v2 ») après une modification importante de ces textes : chaque client devra les accepter à nouveau à sa prochaine visite de son espace. Une simple correction de forme ne demande pas de changer la version."
      >
        <ProForm submitter={submitter} initialValues={{ version: s['legal.termsVersion'] }} onFinish={(v) => save({ 'legal.termsVersion': v.version })}>
          <ProFormText name="version" label="Version à faire accepter" width="sm" rules={[{ required: true, pattern: /^[A-Za-z0-9._-]{1,20}$/, message: 'Lettres, chiffres, point ou tiret (20 caractères au plus)' }]} />
        </ProForm>
      </Section>
    </>
  );
}

function CrmTab({ s }: { s: Settings }) {
  const save = useSave();
  const sla = s['leads.slaMinutes'] as Record<string, number>;
  const bh = s['leads.businessHours'] as { days: Record<string, [number, number]>; holidays: string[]; timeZone: string };
  // Absent d'une API antérieure au 22/12/2026 : section masquée
  const rh = s['leads.responseHours'] as ResponseHours | undefined;
  return (
    <>
      <Section title="Délai de premier contact par rubrique" help="En minutes ouvrées : au-delà, la demande est signalée en retard et l’équipe est alertée.">
        <ProForm submitter={submitter} initialValues={sla} onFinish={(v) => save({ 'leads.slaMinutes': Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number')) })}>
          <Row gutter={16}>
            {Object.entries(LEAD_RUBRICS).map(([k, label]) => (
              <Col key={k} xs={12} md={6}>
                {/* admin-21 : champ vide = délai par défaut de l'API (240 min), dit explicitement */}
                <ProFormDigit name={k} label={k === 'account' ? 'Compte (crédits, aide)' : label} min={5} max={10080} placeholder="240 (par défaut)" tooltip={sla[k] === undefined ? 'Non réglé : 240 minutes ouvrées par défaut.' : undefined} />
              </Col>
            ))}
          </Row>
        </ProForm>
      </Section>
      <Section title="Heures ouvrées de l’équipe (heure du Maroc)" help="Servent au calcul des délais de rappel (7 j/7, 9 h – 19 h par défaut). Jour non coché = fermé. Les jours fériés suspendent le décompte. Les horaires affichés aux visiteurs se règlent dans « Société et contact ».">
        <ProForm
          submitter={submitter}
          initialValues={{
            ...Object.fromEntries(DAYS.flatMap(([d]) => [[`open_${d}`, !!bh.days[d]], [`from_${d}`, bh.days[d]?.[0] ?? 9], [`to_${d}`, bh.days[d]?.[1] ?? 18]])),
            holidays: bh.holidays.join('\n'),
          }}
          onFinish={(v) => {
            const days = Object.fromEntries(DAYS.filter(([d]) => v[`open_${d}`]).map(([d]) => [d, [Number(v[`from_${d}`]), Number(v[`to_${d}`])]]));
            const holidays = String(v.holidays ?? '').split(/\s+/).map((x) => x.trim()).filter(Boolean);
            return save({ 'leads.businessHours': { days, holidays, timeZone: bh.timeZone } });
          }}
        >
          {DAYS.map(([d, label]) => (
            <ProForm.Group key={d}>
              <ProFormSwitch name={`open_${d}`} label={label} />
              <ProFormDigit name={`from_${d}`} label="De (h)" min={0} max={24} width="xs" />
              <ProFormDigit name={`to_${d}`} label="À (h)" min={0} max={24} width="xs" />
            </ProForm.Group>
          ))}
          <ProFormTextArea name="holidays" label="Jours fériés (un par ligne, AAAA-MM-JJ)" fieldProps={{ rows: 6 }} rules={[{ pattern: /^(\s*\d{4}-\d{2}-\d{2}\s*)*$/, message: 'Format AAAA-MM-JJ, un par ligne.' }]} />
        </ProForm>
      </Section>
      {rh && <ResponseHoursSection rh={rh} />}
    </>
  );
}

type ResponseHours = { days: Record<string, [number, number]>; holidays: string[]; timeZone: string; targetMinutes: number };

/** Heures ouvrées du délai de première réponse (réglage `leads.responseHours`, API du 22/12/2026). */
function ResponseHoursSection({ rh }: { rh: ResponseHours }) {
  const save = useSave();
  return (
    <Section
      title="Délai de première réponse : heures ouvrées et objectif"
      help="Sert à mesurer la promesse « Réponse sous 2 h ouvrées » (statistiques du tableau de bord, liste et fiche des demandes). Jour non coché = non compté. Un changement recalcule tous les délais, y compris passés."
    >
      <ProForm
        submitter={submitter}
        initialValues={{
          ...Object.fromEntries(DAYS.flatMap(([d]) => [[`open_${d}`, !!rh.days[d]], [`from_${d}`, rh.days[d]?.[0] ?? 9], [`to_${d}`, rh.days[d]?.[1] ?? 18]])),
          holidays: rh.holidays.join('\n'),
          targetMinutes: rh.targetMinutes,
        }}
        onFinish={(v) => {
          const days = Object.fromEntries(DAYS.filter(([d]) => v[`open_${d}`]).map(([d]) => [d, [Number(v[`from_${d}`]), Number(v[`to_${d}`])]]));
          const holidays = String(v.holidays ?? '').split(/\s+/).map((x) => x.trim()).filter(Boolean);
          return save({ 'leads.responseHours': { days, holidays, timeZone: rh.timeZone, targetMinutes: Number(v.targetMinutes) } });
        }}
      >
        <ProFormDigit name="targetMinutes" label="Objectif (minutes ouvrées)" min={5} max={10080} width="sm" rules={[{ required: true }]} tooltip="120 = 2 h ouvrées." />
        {DAYS.map(([d, label]) => (
          <ProForm.Group key={d}>
            <ProFormSwitch name={`open_${d}`} label={label} />
            <ProFormDigit name={`from_${d}`} label="De (h)" min={0} max={24} width="xs" />
            <ProFormDigit name={`to_${d}`} label="À (h)" min={0} max={24} width="xs" />
          </ProForm.Group>
        ))}
        <ProFormTextArea name="holidays" label="Jours fériés (un par ligne, AAAA-MM-JJ)" fieldProps={{ rows: 6 }} rules={[{ pattern: /^(\s*\d{4}-\d{2}-\d{2}\s*)*$/, message: 'Format AAAA-MM-JJ, un par ligne.' }]} />
      </ProForm>
    </Section>
  );
}

function FinanceTab({ s }: { s: Settings }) {
  const save = useSave();
  const r = s['finance.indicativeRates'] as { credit: { min: number; max: number }; leasing: { min: number; max: number }; maxDebtRatio: number; updatedLabel: string };
  const cl = s['finance.documentsChecklist'] as Record<string, string[]>;
  return (
    <>
      <Section title="Taux indicatifs du simulateur" help="Jamais présentés comme une offre : fourchette à confirmer par le partenaire.">
        <ProForm
          submitter={submitter}
          initialValues={{ cMin: r.credit.min, cMax: r.credit.max, lMin: r.leasing.min, lMax: r.leasing.max, debt: r.maxDebtRatio, label: r.updatedLabel }}
          onFinish={(v) => save({ 'finance.indicativeRates': { credit: { min: v.cMin, max: v.cMax }, leasing: { min: v.lMin, max: v.lMax }, maxDebtRatio: v.debt, updatedLabel: v.label } })}
        >
          <ProForm.Group>
            <ProFormDigit name="cMin" label="Crédit : taux min (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="cMax" label="Crédit : taux max (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="lMin" label="Leasing : taux min (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
            <ProFormDigit name="lMax" label="Leasing : taux max (%)" min={0} max={30} fieldProps={{ step: 0.1 }} />
          </ProForm.Group>
          <ProFormDigit name="debt" label="Taux d’endettement maximum (0,1 à 0,7)" min={0.1} max={0.7} fieldProps={{ step: 0.05 }} />
          <ProFormText name="label" label="Mention affichée" rules={[{ max: 80 }]} />
        </ProForm>
      </Section>
      <Section title="Pièces à fournir selon la situation">
        <ProForm
          submitter={submitter}
          initialValues={{ installed: cl.installed?.join('\n'), installing: cl.installing?.join('\n'), student: cl.student?.join('\n') }}
          onFinish={(v) => {
            const lines = (x: unknown) => String(x ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
            return save({ 'finance.documentsChecklist': { installed: lines(v.installed), installing: lines(v.installing), student: lines(v.student) } });
          }}
        >
          <ProFormTextArea name="installed" label="Praticien installé (une pièce par ligne)" fieldProps={{ rows: 5 }} />
          <ProFormTextArea name="installing" label="En cours d’installation" fieldProps={{ rows: 5 }} />
          <ProFormTextArea name="student" label="Étudiant" fieldProps={{ rows: 3 }} />
        </ProForm>
      </Section>
    </>
  );
}

function TransferTab({ s }: { s: Settings }) {
  const save = useSave();
  const val = s['transfer.valuation'] as Record<string, number>;
  const fees = s['transfer.feeFormulas'] as { active: string; formulas: { key: string; label: string; fixedFeeMad: number; successFeePercent: number; description: string }[] };
  return (
    <>
      <Section title="Estimation indicative d’un cabinet" help="Fourchette = chiffre d’affaires annuel × multiples, avec bonus d’ancienneté et par fauteuil.">
        <ProForm submitter={submitter} initialValues={val} onFinish={(v) => save({ 'transfer.valuation': v })}>
          <ProForm.Group>
            <ProFormDigit name="revenueMultipleLow" label="Multiple bas" min={0} max={5} fieldProps={{ step: 0.05 }} />
            <ProFormDigit name="revenueMultipleHigh" label="Multiple haut" min={0} max={5} fieldProps={{ step: 0.05 }} />
          </ProForm.Group>
          <ProForm.Group>
            <ProFormDigit name="seniorityBonusPerYear" label="Bonus par année d’ancienneté" min={0} max={0.05} fieldProps={{ step: 0.005 }} />
            <ProFormDigit name="seniorityBonusMax" label="Bonus d’ancienneté maximum" min={0} max={0.5} fieldProps={{ step: 0.01 }} />
            <ProFormDigit name="chairBonus" label="Bonus par fauteuil" min={0} max={0.2} fieldProps={{ step: 0.01 }} />
          </ProForm.Group>
        </ProForm>
      </Section>
      <Section title="Formules d’accompagnement des cessions">
        <ProForm submitter={submitter} initialValues={fees} onFinish={(v) => save({ 'transfer.feeFormulas': { active: v.active, formulas: v.formulas ?? [] } })}>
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
        </ProForm>
      </Section>
    </>
  );
}

function CareerTab({ s }: { s: Settings }) {
  const save = useSave();
  return (
    <Section title="Candidatures" help="Si le recruteur n’a pas répondu à une candidature après ce délai, il reçoit une relance (cloche, et e-mail selon le budget d’envoi).">
      <ProForm submitter={submitter} initialValues={{ days: s['career.applicationReminderDays'] }} onFinish={(v) => save({ 'career.applicationReminderDays': v.days })}>
        <ProFormDigit name="days" label="Relance d’une candidature sans réponse (jours)" min={1} max={30} rules={[{ required: true }]} width="xs" />
      </ProForm>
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
  const save = useSave();
  const g = s['geo.providers'] as GeoProviders;
  return (
    <Section title="Cartes et adresses" help="Automatique : Google tant que l’usage du mois reste sous le seuil, puis carte et recherche d’adresses Wisal jusqu’au mois suivant (alerte e-mail à l’équipe). Quotas = parts gratuites mensuelles de Google.">
      <ProForm
        submitter={submitter}
        initialValues={{ mode: g.mode, thresholdPct: g.thresholdPct, ...g.caps }}
        onFinish={(v) => save({ 'geo.providers': { mode: v.mode, thresholdPct: v.thresholdPct, caps: Object.fromEntries(GEO_CAPS.map(([k]) => [k, v[k]])) } })}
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
      </ProForm>
    </Section>
  );
}

/** Conservation du journal des e-mails (tech-07, CORRECTIFS-A) : affiché quand l'API expose le réglage. */
function EmailsTab({ s }: { s: Settings }) {
  const save = useSave();
  return (
    <Section title="Journal des e-mails" help="Au-delà de cette durée, les lignes du journal (destinataire, objet, statut) sont supprimées automatiquement (loi 09-08 : ne garder que le nécessaire).">
      <ProForm submitter={submitter} initialValues={{ months: s['emails.retentionMonths'] }} onFinish={(v) => save({ 'emails.retentionMonths': v.months })}>
        <ProFormDigit name="months" label="Durée de conservation (mois)" min={1} max={120} rules={[{ required: true }]} width="xs" />
      </ProForm>
    </Section>
  );
}

function EquipTab({ s }: { s: Settings }) {
  const save = useSave();
  const p = s['equip.pricing'] as { globalCoefficient: number; roundTo: number };
  const amd = s['equip.allMedicalDental'] as { enabled: boolean };
  return (
    <Section title="Prix du catalogue d’équipement">
      <ProForm submitter={submitter} initialValues={{ ...p, amd: amd.enabled }} onFinish={(v) => save({ 'equip.pricing': { globalCoefficient: v.globalCoefficient, roundTo: v.roundTo }, 'equip.allMedicalDental': { enabled: !!v.amd } })}>
        <ProFormDigit name="globalCoefficient" label="Coefficient général (marge ou remise)" min={0.1} max={10} fieldProps={{ step: 0.05 }} />
        <ProFormDigit name="roundTo" label="Arrondir les prix à (MAD)" min={1} max={10000} />
        <ProFormSwitch name="amd" label="Afficher le catalogue All Medical Dental" />
      </ProForm>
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
