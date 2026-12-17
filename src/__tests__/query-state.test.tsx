// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { QueryState } from '@/components/query-state';
import { ApiError } from '@/lib/api';

afterEach(cleanup);

describe('QueryState', () => {
  it('affiche un refus d’accès clair sur 403', () => {
    render(<QueryState isPending={false} error={new ApiError(403, 'FORBIDDEN', 'Accès refusé.')}>contenu</QueryState>);
    expect(screen.getByText('Accès refusé')).toBeTruthy();
    expect(screen.queryByText('contenu')).toBeNull();
  });
  it('affiche le message MFA de l’API', () => {
    render(<QueryState isPending={false} error={new ApiError(403, 'MFA_REQUIRED', 'Activez la double authentification.')}>x</QueryState>);
    expect(screen.getByText('Activez la double authentification.')).toBeTruthy();
  });
  it('affiche l’erreur de l’API', () => {
    render(<QueryState isPending={false} error={new ApiError(500, 'ERROR', 'Panne momentanée.')}>x</QueryState>);
    expect(screen.getByText('Panne momentanée.')).toBeTruthy();
  });
  it('affiche le contenu une fois chargé', () => {
    render(<QueryState isPending={false} error={null}>contenu</QueryState>);
    expect(screen.getByText('contenu')).toBeTruthy();
  });
});
