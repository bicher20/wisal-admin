import { CheckCircleFilled, ClockCircleFilled, MinusCircleOutlined } from '@ant-design/icons';
import { Tag, Typography } from 'antd';
import { BRAND } from '@/lib/brand';
import { fmtDate, fmtDateTime, isPast } from '@/lib/format';
import { CABINET_KINDS, LEAD_RUBRICS } from '@/lib/labels';
import type { LeadDetail } from '@/lib/types';
import type { ForwardRow } from './project';

type Step = NonNullable<LeadDetail['journey']>['steps'][number];
const ICON: Record<Step['state'], React.ReactNode> = {
  done: <CheckCircleFilled style={{ color: BRAND.good }} />,
  waiting: <ClockCircleFilled style={{ color: BRAND.warning }} />,
  next: <MinusCircleOutlined style={{ color: BRAND.hint }} />,
};
const state = (s: Step) => (s.state === 'done' ? (s.at ? `Le ${fmtDate(s.at)}` : 'Fait') : s.state === 'waiting' ? 'Attend le client' : 'À venir');

/** Fait et restant, tels que le client les lit : mêmes étapes, mêmes mots, données par l'API. Rien avec une API qui ne les donne pas. */
export function LeadJourney({ lead: l }: { lead: LeadDetail }) {
  const j = l.journey;
  if (!j) return null;
  return (
    <section aria-label="Où en est la demande" data-testid="suite-demande">
      <Typography.Text type="secondary">Où en est la demande, comme le client le voit</Typography.Text>
      <ol className="crm-journey">
        {j.steps.map((s) => (
          <li key={s.key} aria-current={s.key === j.step ? 'step' : undefined} className={s.state}>
            <span aria-hidden>{ICON[s.state]}</span>
            <span>
              <span className="crm-journey-label">{s.label}</span>
              <Typography.Text type="secondary" style={{ display: 'block' }}>{state(s)}{s.names.length ? ` · ${s.names.join(', ')}` : ''}</Typography.Text>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Rappel promis au client, tant que personne ne lui a répondu : la date qu'il a lue. */
export function PromisedCallback({ lead: l }: { lead: LeadDetail }) {
  const at = l.journey?.callbackBy;
  if (!at || l.closedAt) return null;
  const late = isPast(at);
  return <Tag color={late ? 'error' : 'processing'} data-testid="rappel-promis" style={{ whiteSpace: 'normal' }}>{late ? 'Rappel promis au client, dépassé depuis le' : 'Rappel promis au client avant le'} {fmtDateTime(at)}</Tag>;
}

const REPLY: Record<string, string> = { sent: 'pas encore vue', viewed: 'vue, sans réponse', quoted: 'a répondu', declined: 'a décliné' };

/** Type de projet et personnes concernées, lus dans la demande : le responsable, les professionnels sollicités, les partenaires acceptés. */
export function WhoAndWhat({ lead: l, forwards, staffName }: { lead: LeadDetail; forwards: ForwardRow[]; staffName: (id: string | null) => string }) {
  const pros = forwards.map((f) => `${f.proName} (${f.chosen ? 'retenu par le client' : (REPLY[f.forwardStatus] ?? f.forwardStatus)})`);
  const known = new Set(forwards.map((f) => f.proName));
  const partners = [...new Set((l.consents ?? []).filter((c) => !c.withdrawnAt && !known.has(c.partnerName)).map((c) => `${c.partnerName} (accepté par le client)`))];
  const p = l.cabinetProject;
  const rows: [string, string[]][] = [
    ['Projet', [[LEAD_RUBRICS[l.rubric] ?? l.rubric, p && (CABINET_KINDS[p.kind] ?? p.kind)].filter(Boolean).join(' · ')]],
    ['Responsable', [l.assigneeId ? staffName(l.assigneeId) : 'Personne pour l’instant']],
    ...((pros.length + partners.length ? [['Interviennent', [...pros, ...partners]]] : []) as [string, string[]][]),
  ];
  return (
    <dl className="crm-who" data-testid="qui-quoi">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v.map((x) => <span key={x}>{x}</span>)}</dd>
        </div>
      ))}
    </dl>
  );
}
