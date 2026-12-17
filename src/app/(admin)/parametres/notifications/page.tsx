import { redirect } from 'next/navigation';

/** Lien des emails de test de l'API : renvoie vers l'onglet des réglages de notifications. */
export default function Page() {
  redirect('/notifications?onglet=reglages');
}
