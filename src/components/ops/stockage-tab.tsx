'use client';

import { ProForm, ProFormDigit, ProFormSwitch } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Col, Descriptions, Row, Statistic, Table, Typography } from 'antd';
import Link from 'next/link';
import { fmtBytes } from '@/components/cms/media-library';
import { QueryState } from '@/components/query-state';
import { api, errorMessage } from '@/lib/api';
import { fmtDateTime, fmtNumber } from '@/lib/format';

type Settings = Record<string, unknown>;
type Usage = {
  measuredAt: string;
  totals: { public: number; private: number; quarantine: number };
  folders: { zone: string; folder: string; files: number; bytes: number }[];
  documents: { count: number; originalBytes: number; storedBytes: number; sharedFiles: number };
};

/** Noms lisibles des dossiers du stockage (une ligne par rubrique). */
const FOLDERS: Record<string, string> = {
  listings: 'Photos des annonces (Immobilier, Cession, Emploi)',
  products: 'Photos Équipement',
  supply: 'Photos Fournitures',
  cms: 'Médiathèque (pages, articles, vidéos)',
  pros: 'Photos des prestataires (Design + Build)',
  inspirations: 'Galerie d’inspiration',
  labs: 'Photos des laboratoires',
  data_room: 'Data room des cessions',
  lead: 'Dossiers de financement',
  career_cv: 'CV des profils candidats',
  career_application: 'CV joints aux candidatures',
  project_request: 'Documents des demandes Design + Build',
  project_quote: 'Devis Design + Build',
  lab_order: 'Fichiers des bons Lab (empreintes 3D, photos)',
};
const ZONES: Record<string, string> = { public: 'Public', private: 'Privé', quarantaine: 'Quarantaine' };

function useSave() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  return async (key: string, value: unknown) => {
    try {
      await api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } });
      void message.success('Paramètres enregistrés');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      return true;
    } catch (e) {
      void message.error(errorMessage(e));
      return false;
    }
  };
}

const submitter = { searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false as const };

function UsageCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['stockage-usage'], queryFn: () => api<Usage>('/api/admin/stockage/usage') });
  const refresh = async () => {
    const fresh = await api<Usage>('/api/admin/stockage/usage?refresh=1');
    qc.setQueryData(['stockage-usage'], fresh);
  };
  const u = q.data;
  const saved = u ? u.documents.originalBytes - u.documents.storedBytes : 0;
  return (
    <Card title="Espace occupé" extra={<Button onClick={refresh} data-testid="stockage-mesurer">Mesurer maintenant</Button>} style={{ marginBottom: 16 }}>
      <QueryState isPending={q.isPending} error={q.error}>
        {u && (
          <>
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col xs={12} md={6}><Statistic title="Fichiers publics" value={fmtBytes(u.totals.public)} /></Col>
              <Col xs={12} md={6}><Statistic title="Documents privés" value={fmtBytes(u.totals.private)} /></Col>
              <Col xs={12} md={6}><Statistic title="Quarantaine" value={fmtBytes(u.totals.quarantine)} /></Col>
              <Col xs={12} md={6}><Statistic title="Gagné sur les documents" value={fmtBytes(Math.max(0, saved))} data-testid="stockage-gain" /></Col>
            </Row>
            <Table
              size="small"
              rowKey={(r) => `${r.zone}/${r.folder}`}
              pagination={false}
              dataSource={u.folders}
              columns={[
                { title: 'Dossier', dataIndex: 'folder', render: (f: string) => FOLDERS[f] ?? f },
                { title: 'Zone', dataIndex: 'zone', render: (z: string) => ZONES[z] ?? z, width: 120 },
                { title: 'Fichiers', dataIndex: 'files', align: 'right', render: (n: number) => fmtNumber(n), width: 110 },
                { title: 'Taille', dataIndex: 'bytes', align: 'right', render: (n: number) => fmtBytes(n), width: 110 },
              ]}
            />
            <Descriptions size="small" column={1} style={{ marginTop: 12 }}>
              <Descriptions.Item label="Documents">
                {fmtNumber(u.documents.count)} document(s) : {fmtBytes(u.documents.originalBytes)} envoyés, {fmtBytes(u.documents.storedBytes)} sur le disque
                {u.documents.sharedFiles > 0 ? ` (${fmtNumber(u.documents.sharedFiles)} envoi(s) identique(s) partagé(s))` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Mesuré le">{fmtDateTime(u.measuredAt)}</Descriptions.Item>
            </Descriptions>
          </>
        )}
      </QueryState>
    </Card>
  );
}

/** Onglet « Stockage » des Paramètres : espace occupé, compression des photos et documents, limites, conservation. */
export function StockageTab({ s }: { s: Settings }) {
  const save = useSave();
  const img = s['storage.images'] as { quality: number; thumbQuality: number; maxPx: number };
  const limits = s['storage.limits'] as { imageMb: number; documentMb: number; cvMb: number; labFileMb: number; videoMb: number };
  const docs = s['storage.documents'] as { compressPdf: boolean; pdfImageMaxPx: number; pdfJpegQuality: number; optimizeImages: boolean; compress3d: boolean; dedupe: boolean };
  const ret = s['storage.retention'] as { cvApplicationMonths: number; tempHours: number; unusedMediaDays: number };
  const trashDays = (s['trash.retentionDays'] as number | undefined) ?? 30;
  const auditMonths = (s['audit.retentionMonths'] as number | undefined) ?? 60;
  return (
    <>
      <UsageCard />
      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Card title="Photos" style={{ marginBottom: 16 }}>
            <Typography.Paragraph type="secondary">Chaque photo est convertie en WebP sans métadonnées (position GPS, appareil) ; l’original n’est pas gardé. Le site sert ensuite la taille adaptée à chaque écran.</Typography.Paragraph>
            <ProForm submitter={submitter} initialValues={img} onFinish={(v) => save('storage.images', { quality: v.quality, thumbQuality: v.thumbQuality, maxPx: v.maxPx })}>
              <ProFormDigit name="quality" label="Qualité de la grande taille" min={60} max={95} extra="80 recommandé : aucune différence visible, poids réduit." rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="thumbQuality" label="Qualité des vignettes" min={50} max={90} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="maxPx" label="Plus grand côté conservé (pixels)" min={800} max={2560} extra="1600 suffit pour un écran d’ordinateur ; s’applique aux nouveaux envois." rules={[{ required: true }]} width="xs" />
            </ProForm>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Tailles maximales des envois (Mo)" style={{ marginBottom: 16 }}>
            <ProForm submitter={submitter} initialValues={limits} onFinish={(v) => save('storage.limits', { imageMb: v.imageMb, documentMb: v.documentMb, cvMb: v.cvMb, labFileMb: v.labFileMb, videoMb: v.videoMb })} layout="horizontal" labelCol={{ span: 12 }}>
              <ProFormDigit name="imageMb" label="Photo" min={1} max={10} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="documentMb" label="Document (PDF, Word, Excel)" min={1} max={25} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="cvMb" label="CV" min={1} max={25} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="labFileMb" label="Fichier Lab (empreinte 3D)" min={1} max={50} rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="videoMb" label="Vidéo (avant compression)" min={5} max={80} rules={[{ required: true }]} width="xs" />
            </ProForm>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Documents" style={{ marginBottom: 16 }}>
            <Typography.Paragraph type="secondary">Optimisation à l’enregistrement, sans perte de lisibilité : un PDF signé électroniquement ou protégé n’est jamais modifié, et l’original est gardé si l’optimisation ne fait rien gagner.</Typography.Paragraph>
            <ProForm submitter={submitter} initialValues={docs} onFinish={(v) => save('storage.documents', { compressPdf: !!v.compressPdf, pdfImageMaxPx: v.pdfImageMaxPx, pdfJpegQuality: v.pdfJpegQuality, optimizeImages: !!v.optimizeImages, compress3d: !!v.compress3d, dedupe: !!v.dedupe })}>
              <ProFormSwitch name="compressPdf" label="Optimiser les PDF" />
              <ProFormDigit name="pdfImageMaxPx" label="Photos et scans : plus grand côté (pixels)" min={1200} max={4000} extra="2500 ≈ 210 ppp sur une page A4 : texte net à l’impression." rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="pdfJpegQuality" label="Qualité des photos dans les PDF" min={60} max={95} rules={[{ required: true }]} width="xs" />
              <ProFormSwitch name="optimizeImages" label="Scans et photos de documents : retirer la position GPS et réduire" />
              <ProFormSwitch name="compress3d" label="Empreintes 3D : compression sans perte" />
              <ProFormSwitch name="dedupe" label="Ne stocker qu’une fois un fichier envoyé plusieurs fois" />
            </ProForm>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Conservation" style={{ marginBottom: 16 }}>
            <Typography.Paragraph type="secondary">
              Appliqué chaque lundi par le ménage du stockage (mode quarantaine ou rapport : écran <Link href="/automatisations">Automatisations</Link>). Les contenus mis à la corbeille sont effacés, fichiers compris, après {trashDays} jours (réglage ci-dessous).
            </Typography.Paragraph>
            <ProForm submitter={submitter} initialValues={ret} onFinish={(v) => save('storage.retention', { cvApplicationMonths: v.cvApplicationMonths, tempHours: v.tempHours, unusedMediaDays: v.unusedMediaDays })}>
              <ProFormDigit
                name="cvApplicationMonths"
                label="Candidatures et CV : effacer après (mois sans nouvelle)"
                min={0}
                max={120}
                extra="0 = jamais. Loi 09-08 : 24 mois est l’usage courant ; à faire valider par le conseil juridique avant de l’activer."
                rules={[{ required: true }]}
                width="xs"
              />
              <ProFormDigit name="unusedMediaDays" label="Médias inutilisés de la médiathèque : effacer après (jours)" min={0} max={365} extra="0 = jamais (ménage manuel depuis la médiathèque)." rules={[{ required: true }]} width="xs" />
              <ProFormDigit name="tempHours" label="Fichiers temporaires abandonnés : effacer après (heures)" min={1} max={168} rules={[{ required: true }]} width="xs" />
            </ProForm>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Corbeille et journal d’audit" style={{ marginBottom: 16 }}>
            <ProForm
              submitter={submitter}
              initialValues={{ trashDays, auditMonths }}
              onFinish={async (v) => (await save('trash.retentionDays', v.trashDays)) && (await save('audit.retentionMonths', v.auditMonths))}
            >
              <ProFormDigit
                name="trashDays"
                label="Corbeille : contenus restaurables pendant (jours)"
                min={7}
                max={365}
                extra="S’applique aux contenus supprimés après l’enregistrement ; un contenu déjà dans la corbeille garde sa date d’effacement."
                rules={[{ required: true }]}
                width="xs"
              />
              <ProFormDigit
                name="auditMonths"
                label="Journal d’audit : conserver (mois)"
                min={12}
                max={120}
                extra="60 mois = 5 ans. Au-delà, les lignes sont effacées chaque nuit ; le journal ne peut être ni modifié ni effacé autrement."
                rules={[{ required: true }]}
                width="xs"
              />
            </ProForm>
          </Card>
        </Col>
      </Row>
    </>
  );
}
