import { redirect } from 'next/navigation';

// Mapperne er nu sagens forside (stifinderen). Gamle links sendes videre.
export default async function Filer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/sager/${id}`);
}
