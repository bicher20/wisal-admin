'use client';

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Col, Dropdown, Form, Input, InputNumber, Row, Space, Switch, Typography } from 'antd';
import { Select } from '@/components/select';
import type { FormListFieldData } from 'antd/es/form/FormList';
import { RUBRICS } from '@/lib/labels';
import { MediaInput } from './media-input';
import { RichText } from './rich-text';

/** Blocs disponibles (mêmes types que l'API) : l'équipe compose des pages sans pouvoir casser le design. */
export const BLOCK_TYPES: Record<string, string> = {
  hero: 'Bandeau d’accueil',
  rich_text: 'Texte',
  stats: 'Chiffres clés',
  cards: 'Cartes',
  faq: 'Questions fréquentes',
  testimonials: 'Témoignages',
  cta: 'Appel à l’action',
  listings: 'Annonces',
  image: 'Image',
  partners: 'Partenaires',
  ad_slot: 'Emplacement publicitaire',
  rubric_grid: 'Grille des rubriques',
  steps: 'Étapes',
  intro: 'Introduction de page',
  notice: 'Mention',
  video: 'Vidéo',
  main: 'Contenu de la rubrique',
};

/** Blocs proposés à l'ajout (« Contenu de la rubrique » existe déjà dans les pages de rubrique et ne s'ajoute pas). */
const ADDABLE = Object.keys(BLOCK_TYPES).filter((k) => k !== 'main');
const RUBRIC_OPTIONS = Object.entries(RUBRICS).filter(([k]) => k !== 'account').map(([value, label]) => ({ value, label }));

/** Icônes connues du site (bloc « Cartes ») : une rubrique, ou un engagement. */
const CARD_ICONS = [
  { label: 'Rubriques', options: RUBRIC_OPTIONS },
  { label: 'Engagements', options: [{ value: 'verifie', label: 'Structure vérifiée' }, { value: 'confidentiel', label: 'Confidentialité' }, { value: 'coordonnees', label: 'Coordonnées protégées' }, { value: 'rappel', label: 'Rappel par un conseiller' }] },
];

const DEFAULTS: Record<string, object> = {
  hero: { title: '', withSearch: false },
  rich_text: { html: '' },
  stats: { items: [{ value: '', label: '' }] },
  cards: { items: [{ title: '' }] },
  faq: { items: [{ question: '', answer: '' }] },
  testimonials: { items: [{ quote: '', author: '' }] },
  cta: { title: '', ctaLabel: '', ctaHref: '/' },
  listings: { rubric: 'immo', limit: 6 },
  image: { image: null, alt: '' },
  partners: { items: [{ name: '' }] },
  ad_slot: { placement: 'guide_inline' },
  rubric_grid: { items: [{ rubric: 'immo' }] },
  steps: { numbering: 'badge', items: [{ title: '' }] },
  intro: { title: '' },
  notice: { text: '' },
  video: { source: 'youtube', title: '' },
};

const hrefRule = { pattern: /^(\/|https:\/\/|mailto:|tel:|#[a-z0-9-]+$)/, message: 'Lien interne (/…), ancre (#…) ou https:// attendu.' };
const req = (msg = 'Champ obligatoire.') => ({ required: true, message: msg });

function Items({ name, render, addLabel, max }: { name: (string | number)[]; render: (f: FormListFieldData) => React.ReactNode; addLabel: string; max: number }) {
  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {fields.map((f) => (
            <Card key={f.key} size="small" extra={<Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Retirer" onClick={() => remove(f.name)} />}>
              {render(f)}
            </Card>
          ))}
          {fields.length < max && (
            <Button icon={<PlusOutlined />} onClick={() => add({})}>
              {addLabel}
            </Button>
          )}
        </Space>
      )}
    </Form.List>
  );
}

function BlockFields({ type, n }: { type: string; n: number }) {
  switch (type) {
    case 'hero':
      return (
        <Row gutter={12}>
          <Col span={24}><Form.Item name={[n, 'eyebrow']} label="Petite étiquette au-dessus du titre"><Input maxLength={80} /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'title']} label="Titre" rules={[req(), { min: 3, max: 120 }]}><Input /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'subtitle']} label="Sous-titre"><Input.TextArea rows={2} maxLength={300} showCount /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'withSearch']} label="Afficher la recherche par ville" valuePropName="checked"><Switch /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'searchPlaceholder']} label="Exemple dans le champ de recherche"><Input maxLength={80} placeholder="Ville : Casablanca, Rabat…" /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'ctaLabel']} label="Texte du bouton"><Input maxLength={40} /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'ctaHref']} label="Lien du bouton (ou page de résultats de la recherche)" rules={[hrefRule]}><Input placeholder="/immo" /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'secondaryLabel']} label="Second bouton (facultatif)"><Input maxLength={40} placeholder="Voir les professionnels" /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'secondaryHref']} label="Lien du second bouton" extra="Lien interne, https:// ou ancre de la page (#annuaire)." rules={[hrefRule]}><Input placeholder="#annuaire" /></Form.Item></Col>
          <Col span={24}>
            <Form.Item name={[n, 'bullets']} label="Arguments sous la recherche ou garanties à droite (5 au plus)" extra="Tapez un argument puis Entrée.">
              <Select mode="tags" maxCount={5} open={false} tokenSeparators={[';']} />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name={[n, 'tiles']} label="Rubriques (4 au plus)" extra="Avec la recherche : choix proposés dans « Je cherche » (Immobilier, Cession, Emploi, Formation, Laboratoires). Sans recherche : tuiles à droite du titre. Nom et description suivent la liste « Rubriques » (Libellés et listes).">
              <Select mode="multiple" maxCount={4} options={RUBRIC_OPTIONS} />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item label="Raccourcis en pastilles sous la recherche (6 au plus)">
              <Items name={[n, 'links']} max={6} addLabel="Ajouter un raccourci" render={(f) => (
                <Row gutter={8}>
                  <Col md={12} span={24}><Form.Item name={[f.name, 'label']} label="Texte" rules={[req(), { min: 2 }]}><Input maxLength={40} placeholder="Cabinets à reprendre" /></Form.Item></Col>
                  <Col md={12} span={24}><Form.Item name={[f.name, 'href']} label="Lien" rules={[req(), hrefRule]}><Input placeholder="/transfer" /></Form.Item></Col>
                </Row>
              )} />
            </Form.Item>
          </Col>
          <Col md={12} span={24}><Form.Item name={[n, 'image']} label="Image (photo du bandeau)" extra="Sans image : illustration par défaut du site."><MediaInput /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'video']} label="Vidéo de fond (à la place de l’image)" extra="Muette, en boucle ; l’affiche la remplace si le visiteur réduit les animations."><MediaInput kind="video" /></Form.Item></Col>
        </Row>
      );
    case 'rich_text':
      return <Form.Item name={[n, 'html']} rules={[req('Le texte est vide.')]}><RichText /></Form.Item>;
    case 'stats':
      return (
        <>
          <Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item>
          <Items name={[n, 'items']} max={6} addLabel="Ajouter un chiffre" render={(f) => (
            <Row gutter={8}>
              <Col span={6}><Form.Item name={[f.name, 'value']} label="Valeur" rules={[req()]}><Input maxLength={30} /></Form.Item></Col>
              <Col span={10}><Form.Item name={[f.name, 'label']} label="Libellé" rules={[req()]}><Input maxLength={80} /></Form.Item></Col>
              <Col span={8}><Form.Item name={[f.name, 'source']} label="Source"><Input maxLength={160} /></Form.Item></Col>
            </Row>
          )} />
        </>
      );
    case 'cards':
      return (
        <>
          <Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item>
          <Items name={[n, 'items']} max={12} addLabel="Ajouter une carte" render={(f) => (
            <Row gutter={8}>
              <Col md={8} span={24}><Form.Item name={[f.name, 'title']} label="Titre" rules={[req()]}><Input maxLength={80} /></Form.Item></Col>
              <Col md={8} span={24}><Form.Item name={[f.name, 'href']} label="Lien" rules={[hrefRule]}><Input /></Form.Item></Col>
              <Col md={8} span={24}><Form.Item name={[f.name, 'icon']} label="Icône" tooltip="Rubrique avec un lien partout : grandes cartes en couleur. Engagement sans lien partout : bande « Pourquoi Wisal ». Sinon : cartes simples."><Select allowClear options={CARD_ICONS} /></Form.Item></Col>
              <Col span={24}><Form.Item name={[f.name, 'text']} label="Texte"><Input.TextArea rows={2} maxLength={300} /></Form.Item></Col>
            </Row>
          )} />
        </>
      );
    case 'faq':
      return (
        <>
          <Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item>
          <Items name={[n, 'items']} max={40} addLabel="Ajouter une question" render={(f) => (
            <>
              <Form.Item name={[f.name, 'question']} label="Question" rules={[req(), { min: 3 }]}><Input maxLength={200} /></Form.Item>
              <Form.Item name={[f.name, 'answer']} label="Réponse" rules={[req()]}><RichText /></Form.Item>
            </>
          )} />
        </>
      );
    case 'testimonials':
      return (
        <Items name={[n, 'items']} max={9} addLabel="Ajouter un témoignage" render={(f) => (
          <>
            <Form.Item name={[f.name, 'quote']} label="Citation" rules={[req(), { min: 10 }]}><Input.TextArea rows={2} maxLength={600} /></Form.Item>
            <Row gutter={8}>
              <Col span={12}><Form.Item name={[f.name, 'author']} label="Auteur" rules={[req(), { min: 2 }]}><Input maxLength={80} /></Form.Item></Col>
              <Col span={12}><Form.Item name={[f.name, 'role']} label="Fonction"><Input maxLength={80} /></Form.Item></Col>
            </Row>
          </>
        )} />
      );
    case 'cta':
      return (
        <Row gutter={12}>
          <Col span={24}><Form.Item name={[n, 'title']} label="Titre" rules={[req(), { min: 3 }]}><Input maxLength={120} /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'text']} label="Texte"><Input.TextArea rows={2} maxLength={300} /></Form.Item></Col>
          <Col span={12}><Form.Item name={[n, 'ctaLabel']} label="Texte du bouton" rules={[req(), { min: 2 }]}><Input maxLength={60} /></Form.Item></Col>
          <Col span={12}><Form.Item name={[n, 'ctaHref']} label="Lien" rules={[req(), hrefRule]}><Input /></Form.Item></Col>
          <Col md={12} span={24}>
            <Form.Item name={[n, 'tone']} label="Style">
              <Select options={[{ value: 'soft', label: 'Sarcelle clair' }, { value: 'navy', label: 'Marine avec image' }]} />
            </Form.Item>
          </Col>
          <Col md={12} span={24}><Form.Item name={[n, 'image']} label="Image (style marine)" extra="Sans image : illustration par défaut du site."><MediaInput /></Form.Item></Col>
        </Row>
      );
    case 'listings':
      return (
        <Row gutter={12}>
          <Col md={10} span={24}><Form.Item name={[n, 'title']} label="Titre"><Input maxLength={120} /></Form.Item></Col>
          <Col md={5} span={12}><Form.Item name={[n, 'rubric']} label="Rubrique" rules={[req()]}><Select options={[{ value: 'immo', label: RUBRICS.immo }, { value: 'transfer', label: RUBRICS.transfer }]} /></Form.Item></Col>
          <Col md={5} span={12}><Form.Item name={[n, 'city']} label="Ville"><Input maxLength={80} /></Form.Item></Col>
          <Col md={4} span={12}><Form.Item name={[n, 'limit']} label="Nombre"><InputNumber min={3} max={12} /></Form.Item></Col>
          <Col md={8} span={12}><Form.Item name={[n, 'moreLabel']} label="Texte du lien « tout voir »"><Input maxLength={40} /></Form.Item></Col>
          <Col md={8} span={12}><Form.Item name={[n, 'moreHref']} label="Lien « tout voir »" rules={[hrefRule]}><Input placeholder="/immo" /></Form.Item></Col>
          <Col md={8} span={24}><Form.Item name={[n, 'emptyText']} label="Texte si aucune annonce"><Input maxLength={200} /></Form.Item></Col>
          <Col md={16} span={24}><Form.Item name={[n, 'text']} label="Phrase sous le titre"><Input maxLength={200} /></Form.Item></Col>
          <Col md={8} span={24}><Form.Item name={[n, 'featured']} label="Seulement « À la une »" valuePropName="checked" extra="Annonces mises en avant, en grandes photos ; bloc masqué s’il n’y en a aucune."><Switch /></Form.Item></Col>
        </Row>
      );
    case 'image':
      return (
        <Row gutter={12}>
          <Col span={24}><Form.Item name={[n, 'image']} label="Image" rules={[req('Choisissez une image.')]}><MediaInput /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'alt']} label="Description pour l’accessibilité" rules={[req(), { min: 3 }]}><Input maxLength={200} /></Form.Item></Col>
          <Col md={12} span={24}><Form.Item name={[n, 'caption']} label="Légende"><Input maxLength={200} /></Form.Item></Col>
        </Row>
      );
    case 'partners':
      return (
        <>
          <Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item>
          <Items name={[n, 'items']} max={24} addLabel="Ajouter un partenaire" render={(f) => (
            <Row gutter={8}>
              <Col md={8} span={24}><Form.Item name={[f.name, 'name']} label="Nom" rules={[req()]}><Input maxLength={80} /></Form.Item></Col>
              <Col md={8} span={24}><Form.Item name={[f.name, 'href']} label="Lien" rules={[hrefRule]}><Input /></Form.Item></Col>
              <Col md={8} span={24}><Form.Item name={[f.name, 'logo']} label="Logo"><MediaInput /></Form.Item></Col>
            </Row>
          )} />
        </>
      );
    case 'ad_slot':
      return (
        <Form.Item name={[n, 'placement']} label="Emplacement" rules={[req()]}>
          <Select options={[{ value: 'guide_inline', label: 'Guides et blog — dans l’article' }, { value: 'home_banner', label: 'Accueil — bandeau' }, { value: 'newsletter', label: 'Newsletter — encart' }]} />
        </Form.Item>
      );
    case 'rubric_grid':
      return (
        <>
          <Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item>
          <Form.Item name={[n, 'text']} label="Phrase sous le titre (facultatif)" extra="Le nombre de contenus publiés s’affiche sous chaque rubrique (masqué s’il n’y en a aucun)."><Input maxLength={200} /></Form.Item>
          <Items name={[n, 'items']} max={12} addLabel="Ajouter une rubrique" render={(f) => (
            <Row gutter={8}>
              <Col md={14} span={24}><Form.Item name={[f.name, 'rubric']} label="Rubrique" rules={[req()]}><Select options={RUBRIC_OPTIONS} /></Form.Item></Col>
              <Col md={10} span={24}><Form.Item name={[f.name, 'badge']} label="Badge (ex. « Nouveau »)"><Input maxLength={20} /></Form.Item></Col>
            </Row>
          )} />
        </>
      );
    case 'steps':
      return (
        <>
          <Row gutter={8}>
            <Col md={16} span={24}><Form.Item name={[n, 'title']} label="Titre (facultatif)"><Input maxLength={120} /></Form.Item></Col>
            <Col md={8} span={24}><Form.Item name={[n, 'numbering']} label="Numérotation"><Select options={[{ value: 'badge', label: 'Pastille 1, 2, 3' }, { value: 'label', label: '« Étape 1 »' }]} /></Form.Item></Col>
          </Row>
          <Items name={[n, 'items']} max={8} addLabel="Ajouter une étape" render={(f) => (
            <Row gutter={8}>
              <Col md={8} span={24}><Form.Item name={[f.name, 'title']} label="Étape" rules={[req(), { min: 2 }]}><Input maxLength={80} /></Form.Item></Col>
              <Col md={16} span={24}><Form.Item name={[f.name, 'text']} label="Explication"><Input.TextArea rows={2} maxLength={300} /></Form.Item></Col>
            </Row>
          )} />
        </>
      );
    case 'intro':
      return (
        <Row gutter={12}>
          <Col span={24}><Form.Item name={[n, 'eyebrow']} label="Petite étiquette"><Input maxLength={80} /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'title']} label="Titre principal de la page" rules={[req(), { min: 3 }]}><Input maxLength={160} showCount /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'text']} label="Texte"><Input.TextArea rows={3} maxLength={400} showCount /></Form.Item></Col>
        </Row>
      );
    case 'notice':
      return (
        <Row gutter={12}>
          <Col span={24}><Form.Item name={[n, 'label']} label="Début en gras (facultatif)"><Input maxLength={60} placeholder="Mention importante :" /></Form.Item></Col>
          <Col span={24}><Form.Item name={[n, 'text']} label="Texte" rules={[req(), { min: 3 }]}><Input.TextArea rows={4} maxLength={1000} showCount /></Form.Item></Col>
        </Row>
      );
    case 'video':
      return <VideoFields n={n} />;
    case 'main':
      return <Typography.Text type="secondary">Emplacement du contenu propre à la rubrique (simulateurs, annuaire, résultats). Déplacez-le avec les flèches ; il ne peut pas être supprimé.</Typography.Text>;
    default:
      return <Typography.Text type="secondary">Bloc inconnu.</Typography.Text>;
  }
}

/** Bloc vidéo : lien YouTube ou Vimeo (lecteur chargé au clic) ou vidéo courte de la médiathèque. */
function VideoFields({ n }: { n: number }) {
  const form = Form.useFormInstance();
  const source = Form.useWatch(['blocks', n, 'source'], form) as string | undefined;
  return (
    <Row gutter={12}>
      <Col md={10} span={24}>
        <Form.Item name={[n, 'source']} label="Source" rules={[req()]}>
          <Select
            options={[{ value: 'youtube', label: 'YouTube (sans cookie)' }, { value: 'vimeo', label: 'Vimeo' }, { value: 'file', label: 'Vidéo de la médiathèque (30 s max.)' }]}
            // La lecture automatique muette ne concerne que les vidéos de la médiathèque (refusée par l'API sinon)
            onChange={(v: string) => v !== 'file' && form.setFieldValue(['blocks', n, 'autoplayMuted'], false)}
          />
        </Form.Item>
      </Col>
      <Col md={14} span={24}>
        {source === 'file' ? (
          <Form.Item name={[n, 'media']} label="Vidéo" rules={[req('Choisissez une vidéo.')]}><MediaInput kind="video" /></Form.Item>
        ) : (
          <Form.Item
            name={[n, 'url']}
            label={source === 'vimeo' ? 'Lien Vimeo' : 'Lien YouTube'}
            rules={[req(), { pattern: source === 'vimeo' ? /^https:\/\/(www\.|player\.)?vimeo\.com\/(video\/)?\d{6,12}/ : /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/)|youtu\.be\/|youtube-nocookie\.com\/embed\/)[A-Za-z0-9_-]{11}/, message: 'Collez le lien de la vidéo (bouton « Partager »).' }]}
          >
            <Input placeholder={source === 'vimeo' ? 'https://vimeo.com/123456789' : 'https://www.youtube.com/watch?v=…'} />
          </Form.Item>
        )}
      </Col>
      <Col md={12} span={24}><Form.Item name={[n, 'title']} label="Titre (lecteurs d’écran)" rules={[req(), { min: 3 }]}><Input maxLength={120} /></Form.Item></Col>
      <Col md={12} span={24}><Form.Item name={[n, 'caption']} label="Légende"><Input maxLength={200} /></Form.Item></Col>
      {source === 'file' && (
        <Col span={24}>
          <Form.Item
            name={[n, 'autoplayMuted']}
            label="Lecture automatique muette"
            valuePropName="checked"
            extra="En boucle et sans le son, seulement quand la vidéo est à l’écran ; jamais si le visiteur a demandé de réduire les animations (l’affiche reste alors fixe). Le son ne démarre qu’au clic. Sous-titres : à ajouter sur la fiche de la vidéo, dans la médiathèque."
          >
            <Switch />
          </Form.Item>
        </Col>
      )}
    </Row>
  );
}

/** Liste ordonnable de blocs (à placer dans un Form antd, champ « blocks »). */
export function BlockEditor() {
  const form = Form.useFormInstance();
  return (
    <Form.List name="blocks">
      {(fields, { add, remove, move }) => (
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          {fields.map((f, i) => {
            const type = form.getFieldValue(['blocks', f.name, 'type']) as string;
            return (
              <Card
                key={f.key}
                size="small"
                title={`${i + 1}. ${BLOCK_TYPES[type] ?? type}`}
                extra={
                  <Space size={0}>
                    <Button type="text" size="small" icon={<ArrowUpOutlined />} aria-label="Monter" disabled={i === 0} onClick={() => move(i, i - 1)} />
                    <Button type="text" size="small" icon={<ArrowDownOutlined />} aria-label="Descendre" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} />
                    {type !== 'main' && <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label="Supprimer le bloc" onClick={() => remove(f.name)} />}
                  </Space>
                }
              >
                <Form.Item name={[f.name, 'type']} hidden>
                  <Input />
                </Form.Item>
                <BlockFields type={type} n={f.name} />
              </Card>
            );
          })}
          {fields.length < 40 && (
            <Dropdown menu={{ items: ADDABLE.map((key) => ({ key, label: BLOCK_TYPES[key] })), onClick: ({ key }) => add({ type: key, ...DEFAULTS[key] }) }}>
              <Button icon={<PlusOutlined />} block type="dashed">
                Ajouter un bloc
              </Button>
            </Dropdown>
          )}
        </Space>
      )}
    </Form.List>
  );
}

/** Nettoie les blocs avant envoi : champs facultatifs vides retirés (l'API refuse les chaînes vides pour les liens et images). */
export function cleanBlocks(blocks: Record<string, unknown>[] = []): Record<string, unknown>[] {
  const clean = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== null && x !== undefined).map(([k, x]) => [k, clean(x)]));
    return typeof v === 'string' ? v.trim() : v;
  };
  return blocks.map((b) => clean(b) as Record<string, unknown>);
}
