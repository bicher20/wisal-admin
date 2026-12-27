'use client';

import { App } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { removeDraft } from '@/lib/form-drafts';
import { useAction } from '@/lib/hooks';
import type { LostReason, Stage } from '@/lib/types';

export function useStages() {
  return useQuery({ queryKey: ['crm-stages'], staleTime: 300_000, queryFn: async () => (await api<{ items: Stage[] }>('/api/admin/crm/config/stages')).items });
}

export function useLostReasons() {
  return useQuery({ queryKey: ['crm-lost-reasons'], staleTime: 300_000, queryFn: async () => (await api<{ items: LostReason[] }>('/api/admin/crm/config/lost-reasons')).items });
}

/** Saisie gardée de la fenêtre de changement d'étape. */
export const stageDraft = (leadId?: string, stage?: string) => `etape#${leadId}:${stage}`;

/**
 * Changement d'étape d'une demande. `seenStage` : étape affichée au moment du geste ; si quelqu'un d'autre a déplacé la demande
 * depuis, l'API refuse, rien ne change et la demande est relue. Une API plus ancienne ne connaît pas ce champ : envoi sans lui.
 */
export function useStageChange(onDone: () => void) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  return useAction(({ id, ...body }: { id: string; stage: string; seenStage: string; lostReason?: string; note?: string; partnerId?: string }) => apiWithNewFields(`/api/admin/crm/leads/${id}/stage`, { body }, ['seenStage']), {
    success: 'Étape mise à jour',
    invalidate: [['leads'], ['overview'], ['db-project']],
    onSuccess: (_r, v) => {
      removeDraft(stageDraft(v.id, v.stage));
      onDone();
    },
    onError: (e) => {
      // Accord retiré, ou autre partenaire accepté entre-temps : la fenêtre reste ouverte et montre les accords actuels
      if (e instanceof ApiError && ['NO_PARTNER_CONSENT', 'PARTNER_REQUIRED'].includes(e.code)) void qc.invalidateQueries({ queryKey: ['leads'] });
      if (!(e instanceof ApiError) || e.code !== 'STAGE_CHANGED') return false;
      void qc.invalidateQueries({ queryKey: ['leads'] });
      onDone();
      void message.warning('Rien n’a été modifié : quelqu’un d’autre a déplacé cette demande entre-temps. Son étape actuelle est maintenant affichée.', 6);
      return true;
    },
  });
}
