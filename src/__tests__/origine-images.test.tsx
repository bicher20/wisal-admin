// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

/** Origine des images (UX-002) : visible sur chaque image, corrigée par l'équipe ; le nombre de photos est celui du site. */
const appels: Appel[] = [];
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => void appels.push({ path, method: init?.method ?? 'GET', body: init?.body })),
}));
const { ReviewPhotos } = await import('@/components/review-photos');

beforeAll(installerNavigateur);
afterEach(cleanup);
const image = (id: string, origine?: 'photo' | 'illustration') => ({ id, small: `http://media.test/${id}-sm.webp`, large: `http://media.test/${id}-lg.webp`, ...(origine ? { origine } : {}) });

describe('origine des images', { timeout: 30_000 }, () => {
  it('un dessin n’est pas compté et se voit ; l’équipe le corrige', async () => {
    const relire = vi.fn();
    afficher(<ReviewPhotos photos={[image('p1', 'photo'), image('p2', 'illustration')]} of="de l’annonce" origin={{ type: 'listing', onChange: relire }} />);
    expect(screen.getByText('Photos (1)')).toBeTruthy();
    expect(screen.getAllByText('Pas sur le site')).toHaveLength(1);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Origine : photo 2' }));
    const liste = await waitFor(() => document.querySelector<HTMLElement>('.ant-select-dropdown')!);
    fireEvent.click(await within(liste).findByText('Vraie photo'));
    await waitFor(() => expect(relire).toHaveBeenCalled());
    expect(appels).toEqual([{ path: '/api/admin/images/listing/p2', method: 'PATCH', body: { origine: 'photo' } }]);
  });

  it('API précédente, sans origine : toutes comptées, aucune liste', () => {
    afficher(<ReviewPhotos photos={[image('p1'), image('p2')]} of="de l’annonce" origin={{ type: 'listing', onChange: () => undefined }} />);
    expect(screen.getByText('Photos (2)')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
