'use client';

import { ProForm, ProFormDigit, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, App, Card, Col, Row, Typography } from 'antd';
import { api, errorMessage } from '@/lib/api';

type Settings = Record<string, unknown>;
type Bi = { fr: string; ar: string };
export type Identity = { name: string; legalForm: Bi; capitalMad: number; rcNumber: string; rcCity: Bi; rcCourt: Bi; address: Bi; publicationDirector: Bi; ice: string; taxId: string };
export type Contact = { phone: string; email: string; privacyEmail: string; hours: Bi };
export type WhatsApp = { enabled: boolean; number: string; messages: Record<'page' | 'listing' | 'order' | 'payment', string>; include: string[]; exclude: string[]; paymentButton: boolean };

/** Liste d'adresses saisie une par ligne → tableau propre (espaces et lignes vides retirés). */
export const linesToList = (v: unknown): string[] =>
  String(v ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const PHONE = { pattern: /^\+?[0-9 .-]{8,24}$/, message: 'Numéro au format international, par exemple +212 6 61 94 31 27.' };
const PATHS = { pattern: /^(\s*\/[a-z0-9\-/]{0,80}\s*)*$/, message: 'Une adresse par ligne, commençant par « / » (minuscules, chiffres, tirets).' };
const submitter = { searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false as const };

function useSave() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  return async (key: string, value: unknown) => {
    try {
      await api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } });
      void message.success('Paramètres enregistrés : le site est mis à jour.');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      return true;
    } catch (e) {
      void message.error(errorMessage(e));
      return false;
    }
  };
}

/** Deux champs côte à côte : français et arabe (pages légales arabes). */
function Bilingual({ name, label, max, required = true }: { name: string; label: string; max: number; required?: boolean }) {
  const rules = required ? [{ required: true, message: 'Obligatoire.' }, { max }] : [{ max }];
  return (
    <Row gutter={16}>
      <Col xs={24} md={12}>
        <ProFormText name={[name, 'fr']} label={`${label} (français)`} rules={rules} />
      </Col>
      <Col xs={24} md={12}>
        <ProFormText name={[name, 'ar']} label={`${label} (arabe)`} rules={rules} fieldProps={{ dir: 'rtl' }} />
      </Col>
    </Row>
  );
}

/**
 * Paramètres › Société et contact (décision du 21/12/2026) : une seule source pour l'identité de l'éditeur (mentions
 * légales, CGU, CGV, confidentialité, pied des e-mails, reçus et devis), le contact affiché sur le site et le bouton
 * WhatsApp. Chaque enregistrement met le site à jour aussitôt (pages légales et pied de page compris).
 */
export function SocieteTab({ s }: { s: Settings }) {
  const save = useSave();
  const identity = s['company.identity'] as Identity;
  const contact = s['contact.public'] as Contact;
  const wa = s['whatsapp.widget'] as WhatsApp;
  return (
    <>
      <Card title="Identité de la société (éditeur de Wisal.ma)" style={{ marginBottom: 16 }}>
        <Typography.Paragraph type="secondary">
          Reprise dans les mentions légales, les CGU, les CGV, la politique de confidentialité, le pied des e-mails, les reçus et les devis. ICE et IF : laissez vide tant qu’ils ne sont pas connus, la ligne n’est alors affichée nulle part. Ne saisissez jamais de numéro de CIN ni de date de naissance.
        </Typography.Paragraph>
        <ProForm<Identity> submitter={submitter} initialValues={identity} onFinish={(v) => save('company.identity', { ...v, ice: (v.ice ?? '').trim(), taxId: (v.taxId ?? '').trim() })}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <ProFormText name="name" label="Raison sociale" rules={[{ required: true, min: 2, max: 120 }]} />
            </Col>
            <Col xs={24} md={6}>
              <ProFormDigit name="capitalMad" label="Capital (MAD)" min={0} rules={[{ required: true }]} />
            </Col>
            <Col xs={24} md={6}>
              <ProFormText name="rcNumber" label="N° de registre du commerce" rules={[{ required: true, max: 40 }]} />
            </Col>
          </Row>
          <Bilingual name="legalForm" label="Forme juridique" max={160} />
          <Bilingual name="rcCity" label="Ville du registre du commerce" max={80} />
          <Bilingual name="rcCourt" label="Tribunal du registre du commerce" max={160} />
          <Bilingual name="address" label="Siège social" max={250} />
          <Bilingual name="publicationDirector" label="Directeur de la publication (nom et qualité)" max={160} />
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <ProFormText name="ice" label="ICE (facultatif)" placeholder="15 chiffres" rules={[{ pattern: /^(\d{15})?$/, message: 'ICE : 15 chiffres, ou vide.' }]} />
            </Col>
            <Col xs={24} md={12}>
              <ProFormText name="taxId" label="Identifiant fiscal – IF (facultatif)" placeholder="Chiffres uniquement" rules={[{ pattern: /^(\d{4,12})?$/, message: 'IF : chiffres uniquement, ou vide.' }]} />
            </Col>
          </Row>
        </ProForm>
      </Card>

      <Card title="Contact affiché sur le site" style={{ marginBottom: 16 }}>
        <Typography.Paragraph type="secondary">Pied de page, pages légales, mentions de paiement (« coordonnées bancaires sur demande »), reçus et devis. Le délai de rappel promis (« sous 2 heures ») se règle dans les textes ; les heures servant au calcul des délais sont dans l’onglet « CRM et délais ».</Typography.Paragraph>
        <ProForm<Contact> submitter={submitter} initialValues={contact} onFinish={(v) => save('contact.public', v)}>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <ProFormText name="phone" label="Téléphone (aussi WhatsApp)" rules={[{ required: true }, PHONE]} />
            </Col>
            <Col xs={24} md={8}>
              <ProFormText name="email" label="E-mail de contact" rules={[{ required: true, type: 'email', message: 'Adresse e-mail invalide.' }]} />
            </Col>
            <Col xs={24} md={8}>
              <ProFormText name="privacyEmail" label="E-mail « données personnelles »" rules={[{ required: true, type: 'email', message: 'Adresse e-mail invalide.' }]} />
            </Col>
          </Row>
          <Bilingual name="hours" label="Horaires affichés" max={80} />
        </ProForm>
      </Card>

      <Card title="Boutons WhatsApp" style={{ marginBottom: 16 }}>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Simple lien wa.me : aucun script WhatsApp ni cookie sur le site. Le message prérempli dépend de la page."
          description="Variables : {lien} (adresse de la page), {titre} (titre de l’annonce, ou ce qui est réglé pour un paiement), {reference} (référence de la commande ou du paiement)."
        />
        <ProForm
          submitter={submitter}
          initialValues={{ ...wa, include: wa.include.join('\n'), exclude: wa.exclude.join('\n') }}
          onFinish={(v) => save('whatsapp.widget', { enabled: !!v.enabled, paymentButton: !!v.paymentButton, number: v.number, messages: v.messages, include: linesToList(v.include), exclude: linesToList(v.exclude) })}
        >
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <ProFormSwitch name="enabled" label="Bouton flottant (bas de l’écran, à droite)" />
            </Col>
            <Col xs={24} md={8}>
              <ProFormSwitch name="paymentButton" label="Bouton « Payer ou poser une question via WhatsApp » (paiement, commande)" />
            </Col>
            <Col xs={24} md={8}>
              <ProFormText name="number" label="Numéro WhatsApp" rules={[{ required: true }, PHONE]} />
            </Col>
          </Row>
          <ProFormTextArea name={['messages', 'page']} label="Message : page quelconque" rules={[{ required: true, max: 300 }]} fieldProps={{ rows: 2, maxLength: 300, showCount: true }} />
          <ProFormTextArea name={['messages', 'listing']} label="Message : fiche (annonce, offre, formation, produit)" rules={[{ required: true, max: 300 }]} fieldProps={{ rows: 2, maxLength: 300, showCount: true }} />
          <ProFormTextArea name={['messages', 'order']} label="Message : commande ou paiement (référence)" rules={[{ required: true, max: 300 }]} fieldProps={{ rows: 2, maxLength: 300, showCount: true }} />
          <ProFormTextArea name={['messages', 'payment']} label="Message : bouton de paiement (ce qui est réglé)" rules={[{ required: true, max: 300 }]} fieldProps={{ rows: 2, maxLength: 300, showCount: true }} />
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <ProFormTextArea name="include" label="Pages où le bouton flottant s’affiche (une adresse par ligne ; « / » = tout le site)" rules={[{ required: true }, PATHS]} fieldProps={{ rows: 4 }} />
            </Col>
            <Col xs={24} md={12}>
              <ProFormTextArea name="exclude" label="Pages exclues (une adresse par ligne)" rules={[PATHS]} fieldProps={{ rows: 4 }} />
            </Col>
          </Row>
        </ProForm>
      </Card>
    </>
  );
}
