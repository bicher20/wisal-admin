import { CheckCircleFilled, ClockCircleOutlined, EditOutlined, MailOutlined, MinusCircleOutlined, MinusOutlined, WarningFilled } from '@ant-design/icons';
import { Typography } from 'antd';
import { BRAND } from '@/lib/brand';
import { CABINET_BLOCKS, CABINET_KINDS, CABINET_STATES, CABINET_STEPS, CABINET_UNDERWAY } from '@/lib/labels';
import type { CabinetProject } from '@/lib/types';

const ICONS: Record<string, React.ReactNode> = {
  done: <CheckCircleFilled style={{ color: BRAND.good }} />,
  answered: <MailOutlined style={{ color: BRAND.warning }} />,
  waiting: <ClockCircleOutlined style={{ color: BRAND.accent }} />,
  active: <EditOutlined style={{ color: BRAND.accent }} />,
  blocked: <WarningFilled style={{ color: BRAND.danger }} />,
  skipped: <MinusOutlined style={{ color: BRAND.hint }} />,
};
const QUIET = ['skipped', 'todo'];

/** Projet de cabinet auquel le client a rattaché sa demande : les mêmes états que dans son espace, sans montant ni note. La raison d'un blocage n'arrive que parce qu'une demande est liée ; le client en est prévenu. */
export function CabinetProjectCard({ project: p }: { project: CabinetProject }) {
  const steps = p.steps ?? [];
  const done = steps.filter((s) => s.state === 'done').length;
  const useful = steps.filter((s) => s.state !== 'skipped').length;
  return (
    <div data-testid="projet-cabinet">
      <Typography.Text strong>{p.name}</Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
        {[CABINET_KINDS[p.kind] ?? p.kind, p.city].filter(Boolean).join(' · ')}{useful > 0 && ` · ${done} étape${done > 1 ? 's' : ''} terminée${done > 1 ? 's' : ''} sur ${useful}`}
      </Typography.Paragraph>
      <ul className="crm-steps">
        {steps.map((s) => (
          <li key={s.key}>
            <span aria-hidden>{ICONS[s.state] ?? <MinusCircleOutlined style={{ color: BRAND.hint }} />}</span>
            <span>{CABINET_STEPS[s.key] ?? s.key}</span>
            <Typography.Text type={QUIET.includes(s.state) ? 'secondary' : undefined}>{s.state === 'waiting' && s.inProgress ? CABINET_UNDERWAY : (CABINET_STATES[s.state] ?? s.state)}{s.reply && ' · une réponse l’attend'}</Typography.Text>
            {(s.blockMotive || s.blockReason) && <Typography.Text style={{ gridColumn: '2 / -1' }}>{[s.blockMotive && (CABINET_BLOCKS[s.blockMotive] ?? s.blockMotive), s.blockReason].filter(Boolean).join(' : ')}</Typography.Text>}
          </li>
        ))}
      </ul>
    </div>
  );
}
