import { redirect } from 'next/navigation';

/** Liens des notifications et emails de l'API (/crm/leads/<id>) → fiche du lead. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/crm/${encodeURIComponent(id)}`);
}
