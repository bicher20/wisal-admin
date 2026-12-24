// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { etat, page } from './aide/collegue';

/** Catégories et motif ajoutés à l'API : jamais d'étiquette vide ni de code brut à l'écran. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
beforeAll(installerNavigateur);
beforeEach(() => void (etat.adresse = ''));
afterEach(cleanup);

/** Catégories de l'API (team-notifications.service.ts, lot worker). */
const CATEGORIES: Record<string, string> = {
  new_lead: 'Nouveaux leads', overdue_callback: 'Rappels en retard', chat_message: 'Messages du chat', daily_summary: 'Résumé quotidien', map_quota: 'Quota des cartes Google', email_quota: 'Plafond d’envoi des e-mails',
  weekly_report: 'Rapport hebdomadaire', backup_alert: 'Alertes de sauvegarde', moderation_queue: 'Modération et vérifications', system_alert: 'Alertes techniques', payment_refund: 'Remboursements à examiner',
};
const evenement = (category: string) => ({ id: category, category, title: `Évènement ${category}`, summary: null, link: null, payload: {}, emailOutcome: 'sent', createdAt: '2026-12-23T10:00:00Z', readAt: null, read: false });

describe('notifications de l’équipe', { timeout: 120_000 }, () => {
  it('centre de notifications : chaque catégorie de l’API a son libellé', async () => {
    const { CATEGORY_LABELS, TEAM_CATEGORIES } = await import('@/components/notifications/api');
    expect([...TEAM_CATEGORIES]).toEqual(Object.keys(CATEGORIES));
    expect(CATEGORY_LABELS).toEqual(CATEGORIES);
    etat.donnees = { '/api/admin/team-notifications/feed': { unread: 3, items: ['system_alert', 'payment_refund', 'categorie_future'].map(evenement) } };
    afficher(await page(import('@/app/(admin)/notifications/page')));
    for (const t of ['Alertes techniques', 'Remboursements à examiner', 'categorie_future']) expect(await screen.findByText(t, {}, { timeout: 40_000 })).toBeTruthy();
  });

  const reglages = async (categories: string[]) => {
    etat.adresse = 'onglet=reglages';
    etat.donnees = { '/api/admin/team-notifications/settings': { warnings: [], categories: categories.map((category) => ({ category, label: CATEGORIES[category], enabled: true, recipients: [] })) } };
    afficher(await page(import('@/app/(admin)/notifications/page')));
    return (c: string) => screen.findByTestId(`card-${c}`, {}, { timeout: 40_000 });
  };
  it('réglages : sans destinataire, les alertes techniques vont aux super administrateurs, et c’est dit', async () => {
    const carte = await reglages(['payment_refund', 'system_alert']);
    expect((await carte('system_alert')).textContent).toContain('Super administrateurs');
    expect((await carte('system_alert')).textContent).not.toContain('Aucun destinataire');
    expect((await carte('payment_refund')).textContent).toContain('Aucun destinataire');
    expect(screen.getByText(/sauf les alertes techniques/)).toBeTruthy();
  });
  it('API d’avant, sans ces catégories : rien n’est promis', async () => {
    const carte = await reglages(['new_lead']);
    expect((await carte('new_lead')).textContent).toContain('Aucun destinataire');
    expect(screen.queryByText(/sauf les alertes techniques/)).toBeNull();
  });
});

describe('crédits', { timeout: 120_000 }, () => {
  it('crédits repris après un remboursement : motif en clair', async () => {
    const { CREDIT_REASONS } = await import('@/lib/labels');
    expect(CREDIT_REASONS.refund).toBe('Pack remboursé');
  });
});
