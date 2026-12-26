'use client';

import { ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Empty, Form, Input, List, Pagination, Progress, Radio, Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ModalForm } from '@/components/keep-draft';

/** Studio visuel : génération d'images par IA, toujours validées par un membre de l'équipe avant d'entrer dans la médiathèque. */

export type VisuelFormat = '16:9' | '4:3' | '1:1' | '9:16';
export type VisuelStatut = 'en_attente' | 'en_cours' | 'proposee' | 'validee' | 'rejetee' | 'echec';
export type VisuelModele = { id: string; libelle: string; usage: string; version: number };
export type VisuelsConfig = {
  modeles: VisuelModele[];
  formats: VisuelFormat[];
  variantesMax: number;
  fournisseur: string;
  /** false : aucun fournisseur utilisable sur ce serveur (ex. production sans fournisseur réel). Absent (ancienne API) = disponible. */
  disponible?: boolean;
  budget: { plafond: number; devise: string; consomme: number; restant: number; mois: string };
};
export type VisuelVariante = { numero: number; largeur: number; hauteur: number; octets: number; apercu: string };
export type Generation = {
  id: string;
  demandeurId: string;
  fournisseur: string;
  modele: string | null;
  modelePrompt: string;
  prompt: string;
  parametres: Record<string, unknown>;
  format: VisuelFormat;
  nbVariantes: number;
  statut: VisuelStatut;
  motif: string | null;
  coutEstime: number | null;
  mediaAssetId: string | null;
  varianteValidee: number | null;
  createdAt: string;
  updatedAt: string;
  variantes: VisuelVariante[];
};

export const STATUTS: Record<VisuelStatut, { label: string; color: string }> = {
  en_attente: { label: 'En attente', color: 'default' },
  en_cours: { label: 'En cours', color: 'processing' },
  proposee: { label: 'À valider', color: 'warning' },
  validee: { label: 'Validée', color: 'success' },
  rejetee: { label: 'Rejetée', color: 'default' },
  echec: { label: 'Échec', color: 'error' },
};
const FOURNISSEURS: Record<string, string> = { factice: 'Factice (essais, sans IA)', sdcpp: 'stable-diffusion.cpp (serveur Wisal)', openai: 'OpenAI' };
const FORMATS: Record<VisuelFormat, string> = { '16:9': '16:9 (bandeau)', '4:3': '4:3 (rubrique)', '1:1': '1:1 (vignette)', '9:16': '9:16 (mobile)' };
const enCours = (s?: VisuelStatut) => s === 'en_attente' || s === 'en_cours';
const PER_PAGE = 10;

/** Adresse de l'aperçu privé (servi par l'API après contrôle des droits, cookies de session). */
export const apercuUrl = (v: Pick<VisuelVariante, 'apercu'>) => `${env.NEXT_PUBLIC_API_URL}${v.apercu}`;
const fmtMontant = (n: number | null | undefined, devise: string) => (n === null || n === undefined ? '—' : `${fmtNumber(Math.round(n * 100) / 100)} ${devise}`);

export function StudioVisuel() {
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const config = useQuery({ queryKey: ['visuels-config'], queryFn: () => api<VisuelsConfig>('/api/admin/visuels/modeles') });
  const list = useQuery({
    queryKey: ['visuels', 'liste', page],
    queryFn: () => api<{ total: number; items: Generation[] }>('/api/admin/visuels', { query: { page, perPage: PER_PAGE } }),
    refetchInterval: (q) => (q.state.data?.items.some((g) => enCours(g.statut)) ? 3000 : false),
  });
  return (
    <QueryState isPending={config.isPending} error={config.error}>
      {config.data && (
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          <Alert
            type="warning"
            showIcon
            title="Illustration générée : ne jamais l’utiliser pour une annonce, un produit, un avant/après, un témoignage ou un logo."
            description="Réservée aux illustrations éditoriales (accueil, rubriques, guides, actualités). Chaque image validée est marquée « IA » dans la médiathèque ; ajoutez la légende « Illustration » quand le contexte pourrait laisser croire à une photo réelle."
          />
          {config.data.disponible === false && (
            <Alert
              type="error"
              showIcon
              data-testid="visuels-indisponible"
              title="Studio visuel indisponible sur ce serveur"
              description="Aucun fournisseur d’images n’est configuré (serveur de génération ou API d’images). Les nouvelles générations sont désactivées ; les propositions existantes peuvent encore être consultées ou rejetées. À régler par l’équipe technique (variables VISUELS_FOURNISSEUR et suivantes)."
            />
          )}
          {config.data.disponible !== false && config.data.fournisseur === 'factice' && (
            <Alert type="info" showIcon data-testid="visuels-factice" title="Mode essai : images factices, sans IA" description="Les variantes sont de simples aplats de test : ne les validez pas pour publication." />
          )}
          <Budget c={config.data} />
          <Lancement c={config.data} onLaunched={(g) => { setSelected(g.id); setPage(1); }} />
          {selected && <GenerationDetail id={selected} devise={config.data.budget.devise} />}
          <Card title="Historique des générations" size="small">
            <QueryState isPending={list.isPending} error={list.error} rows={3}>
              {list.data?.items.length ? (
                <List
                  size="small"
                  dataSource={list.data.items}
                  renderItem={(g) => (
                    <List.Item
                      actions={[
                        <Button key="voir" type="link" onClick={() => setSelected(g.id)} aria-label={`Ouvrir la génération du ${fmtDateTime(g.createdAt)}`}>
                          {g.id === selected ? 'Affichée' : 'Voir'}
                        </Button>,
                      ]}
                    >
                      <Space wrap>
                        <Tag color={STATUTS[g.statut].color}>{STATUTS[g.statut].label}</Tag>
                        <Typography.Text>{libelleModele(config.data!, g.modelePrompt)}</Typography.Text>
                        <Typography.Text type="secondary">
                          {g.format} · {g.nbVariantes} variante{g.nbVariantes > 1 ? 's' : ''} · {fmtDateTime(g.createdAt)}
                        </Typography.Text>
                      </Space>
                    </List.Item>
                  )}
                />
              ) : (
                <Empty description="Aucune génération pour l’instant." />
              )}
            </QueryState>
            {(list.data?.total ?? 0) > PER_PAGE && <Pagination current={page} pageSize={PER_PAGE} total={list.data?.total} onChange={setPage} showSizeChanger={false} style={{ marginTop: 12 }} />}
          </Card>
        </Space>
      )}
    </QueryState>
  );
}

const libelleModele = (c: VisuelsConfig, id: string) => {
  const m = c.modeles.find((x) => id === x.id || id.startsWith(`${x.id}@`));
  return m ? `${m.libelle} (v${m.version})` : id;
};

function Budget({ c }: { c: VisuelsConfig }) {
  const { plafond, consomme, devise, mois } = c.budget;
  const pct = plafond > 0 ? Math.min(100, Math.round((consomme / plafond) * 100)) : 0;
  return (
    <Card size="small" title={`Budget du mois (${mois})`} extra={<Typography.Text type="secondary">Fournisseur : {FOURNISSEURS[c.fournisseur] ?? c.fournisseur}</Typography.Text>}>
      <Space orientation="vertical" style={{ width: '100%' }} size={4}>
        <Typography.Text data-testid="visuels-budget">
          {fmtMontant(consomme, devise)} consommés sur {fmtMontant(plafond, devise)} · reste {fmtMontant(c.budget.restant, devise)}
        </Typography.Text>
        <Progress percent={pct} status={pct >= 100 ? 'exception' : 'normal'} showInfo={false} aria-label="Part du budget mensuel consommée" />
        <Typography.Text type="secondary">Au-delà du plafond (Paramètres, réglage « visuels.budget »), toute nouvelle génération est refusée.</Typography.Text>
      </Space>
    </Card>
  );
}

type LancementForm = { modele: string; format: VisuelFormat; variantes: number; precisions?: string };

function Lancement({ c, onLaunched }: { c: VisuelsConfig; onLaunched: (g: Generation) => void }) {
  const [form] = Form.useForm<LancementForm>();
  const modele = Form.useWatch('modele', form);
  const launch = useAction(
    (v: LancementForm) => api<Generation>('/api/admin/visuels', { body: { modele: v.modele, format: v.format, variantes: v.variantes, ...(v.precisions?.trim() ? { precisions: v.precisions.trim() } : {}) } }),
    { success: 'Génération lancée : les variantes s’affichent dès qu’elles sont prêtes', invalidate: [['visuels'], ['visuels-config']], onSuccess: (g) => onLaunched(g) },
  );
  const choisi = c.modeles.find((m) => m.id === modele);
  return (
    <Card size="small" title="Nouvelle génération">
      <Form<LancementForm>
        form={form}
        layout="vertical"
        initialValues={{ modele: c.modeles[0]?.id, format: c.formats[0], variantes: Math.min(2, c.variantesMax) }}
        onFinish={(v) => launch.mutate(v)}
      >
        <Form.Item name="modele" label="Modèle de prompt" rules={[{ required: true, message: 'Choisissez un modèle.' }]} extra={choisi?.usage}>
          <Select options={c.modeles.map((m) => ({ value: m.id, label: `${m.libelle} (v${m.version})` }))} aria-label="Modèle de prompt" />
        </Form.Item>
        <Space wrap size="large" align="start">
          <Form.Item name="format" label="Format" rules={[{ required: true }]}>
            <Radio.Group optionType="button" options={c.formats.map((f) => ({ value: f, label: FORMATS[f] ?? f }))} />
          </Form.Item>
          <Form.Item name="variantes" label="Variantes à comparer" rules={[{ required: true }]}>
            <Radio.Group optionType="button" options={Array.from({ length: c.variantesMax }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} />
          </Form.Item>
        </Space>
        <Form.Item
          name="precisions"
          label="Précisions"
          extra="Décor, ambiance ou cadrage, en quelques mots. Jamais de patient, de nom de prestataire, de marque ni de logo : la demande serait refusée."
          rules={[{ max: 300 }]}
        >
          <Input.TextArea rows={2} maxLength={300} showCount />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={launch.isPending} disabled={c.budget.restant <= 0 || c.disponible === false} data-testid="visuels-lancer">
          Lancer la génération
        </Button>
        {c.budget.restant <= 0 && <Typography.Text type="danger" style={{ marginLeft: 12 }}>Budget du mois épuisé.</Typography.Text>}
      </Form>
    </Card>
  );
}

export function GenerationDetail({ id, devise }: { id: string; devise: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['visuels', 'detail', id],
    queryFn: () => api<Generation>(`/api/admin/visuels/${id}`),
    refetchInterval: (s) => (enCours(s.state.data?.statut) ? 2000 : false),
  });
  const g = q.data;
  const inv = [['visuels'], ['visuels-config'], ['mediatheque']];
  const valider = useAction((v: { numero: number; alt: string; titre?: string }) => api<{ generation: Generation }>(`/api/admin/visuels/${id}/valider`, { body: v }), {
    success: 'Image ajoutée à la médiathèque (origine : IA)',
    invalidate: inv,
  });
  const rejeter = useAction((v: { motif: string }) => api<Generation>(`/api/admin/visuels/${id}/rejeter`, { body: v }), { success: 'Proposition rejetée', invalidate: inv });
  return (
    <Card size="small" title="Proposition" extra={g && <Tag color={STATUTS[g.statut].color} data-testid="visuels-statut">{STATUTS[g.statut].label}</Tag>}>
      <QueryState isPending={q.isPending} error={q.error} rows={4}>
        {g && (
          <Space orientation="vertical" style={{ width: '100%' }} size="middle">
            {enCours(g.statut) && <Alert type="info" showIcon title="Génération en cours : la page se met à jour toute seule." />}
            {g.statut === 'echec' && <Alert type="error" showIcon title="La génération a échoué" description={g.motif ?? undefined} />}
            {g.statut === 'rejetee' && <Alert type="info" showIcon title="Proposition rejetée" description={g.motif ?? undefined} />}
            {g.statut === 'validee' && <Alert type="success" showIcon title={`Variante ${g.varianteValidee ?? ''} validée et ajoutée à la médiathèque.`} />}
            {g.variantes.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${g.format === '9:16' ? 180 : 260}px, 1fr))`, gap: 12 }}>
                {g.variantes.map((v) => (
                  <Card key={v.numero} size="small" styles={{ body: { padding: 8 } }} title={`Variante ${v.numero}`} extra={g.varianteValidee === v.numero ? <Tag color="success">Retenue</Tag> : null}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- aperçu privé servi par l'API après contrôle des droits */}
                    <img src={apercuUrl(v)} alt={`Variante ${v.numero} proposée`} style={{ width: '100%', height: 'auto', borderRadius: 6, display: 'block' }} />
                    <Typography.Text type="secondary" style={{ display: 'block', margin: '6px 0' }}>
                      {v.largeur} × {v.hauteur} px · {Math.round(v.octets / 1024)} Ko
                    </Typography.Text>
                    {g.statut === 'proposee' && (
                      <ModalForm<{ alt: string; titre?: string }>
                        draftId={`${id}:${v.numero}`}
                        title={`Valider la variante ${v.numero}`}
                        trigger={<Button type="primary" block data-testid={`visuels-valider-${v.numero}`}>Valider cette variante</Button>}
                        submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
                        modalProps={{ destroyOnHidden: true }}
                        onFinish={async (f) => {
                          await valider.mutateAsync({ numero: v.numero, alt: f.alt.trim(), ...(f.titre?.trim() ? { titre: f.titre.trim() } : {}) });
                          void qc.invalidateQueries({ queryKey: ['visuels', 'detail', id] });
                          return true;
                        }}
                      >
                        <ProFormTextArea
                          name="alt"
                          label="Texte alternatif"
                          extra="Décrivez ce que montre l’image en une phrase (lecteurs d’écran, Google)."
                          fieldProps={{ rows: 2, maxLength: 200, showCount: true }}
                          rules={[
                            { required: true, whitespace: true, message: 'Le texte alternatif est obligatoire.' },
                            { min: 3, message: '3 caractères au moins.' },
                            { max: 200 },
                          ]}
                        />
                        <ProFormText name="titre" label="Titre (pour retrouver le fichier)" fieldProps={{ maxLength: 120 }} rules={[{ max: 120 }]} />
                      </ModalForm>
                    )}
                  </Card>
                ))}
              </div>
            )}
            {g.statut === 'proposee' && (
              <ModalForm<{ motif: string }>
                draftId={id}
                title="Rejeter la proposition"
                trigger={<Button danger data-testid="visuels-rejeter">Rejeter toutes les variantes</Button>}
                submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
                modalProps={{ destroyOnHidden: true }}
                onFinish={async (f) => {
                  await rejeter.mutateAsync({ motif: f.motif.trim() });
                  return true;
                }}
              >
                <ProFormTextArea
                  name="motif"
                  label="Motif"
                  extra="Ce qui ne convient pas (aide à améliorer les modèles de prompt)."
                  fieldProps={{ rows: 2, maxLength: 300, showCount: true }}
                  rules={[{ required: true, whitespace: true, message: 'Indiquez le motif du rejet.' }, { min: 3, message: '3 caractères au moins.' }, { max: 300 }]}
                />
              </ModalForm>
            )}
            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label="Modèle de prompt">{g.modelePrompt}</Descriptions.Item>
              <Descriptions.Item label="Fournisseur">{[FOURNISSEURS[g.fournisseur] ?? g.fournisseur, g.modele].filter(Boolean).join(' · ')}</Descriptions.Item>
              <Descriptions.Item label="Format">{FORMATS[g.format] ?? g.format}</Descriptions.Item>
              <Descriptions.Item label="Coût estimé">{fmtMontant(g.coutEstime, devise)}</Descriptions.Item>
              <Descriptions.Item label="Demandée le">{fmtDateTime(g.createdAt)}</Descriptions.Item>
              <Descriptions.Item label="Prompt envoyé">
                <Typography.Paragraph ellipsis={{ rows: 2, expandable: true, symbol: 'Afficher tout' }} style={{ marginBottom: 0 }}>
                  {g.prompt}
                </Typography.Paragraph>
              </Descriptions.Item>
            </Descriptions>
          </Space>
        )}
      </QueryState>
    </Card>
  );
}
