import type { Metadata } from 'next';
import { Opslag } from './FilTjek';

export const metadata: Metadata = { title: 'Tjek en underskrift – Structly' };

// Alle kan tjekke en underskrift fra Structly med kontrolkoden eller selve PDF'en.
export default function Verificer() {
  return (
    <>
      <section className="off-bredde off-sidehoved">
        <h1>Tjek en underskrift</h1>
        <p className="off-intro">
          Se, hvem der har underskrevet et dokument fra Structly og hvornår, og om PDF’en er ændret siden.
        </p>
      </section>
      <section className="off-bredde vf">
        <Opslag />
      </section>
    </>
  );
}
