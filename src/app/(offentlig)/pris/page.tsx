import type { Metadata } from 'next';
import { Kontakt } from './Kontakt';

export const metadata: Metadata = { title: 'Pris og kontakt – Structly' };

export default function Pris() {
  return (
    <>
      <section className="off-bredde off-sidehoved">
        <h1>Én pris pr. bruger</h1>
        <p className="off-intro">Alle funktioner er med. Kontrollanter bruger Structly gratis.</p>
      </section>

      <section className="off-bredde off-pris" aria-label="Priser">
        <div className="off-pris-hoved">
          <p className="off-pris-navn">Structly</p>
          <p className="off-pris-beloeb"><span className="num">550&nbsp;kr.</span></p>
          <p className="off-pris-enhed">pr. bruger pr. måned, ekskl. moms</p>
          <p className="off-pris-gratis">De første 3 måneder er gratis.</p>
          <a href="#kontakt" className="off-knap primaer">Start gratis prøveperiode</a>
        </div>
        <ul className="off-pris-liste">
          <li>AI-udkast i jeres skabeloner og rapportstil</li>
          <li>Vidensbase med jeres Eurocodes, anvisninger og tidligere sager</li>
          <li>Opslag i BR18</li>
          <li>Filer, A0 Dokumentfortegnelse og revisioner</li>
          <li>Kontrolforløb efter SBi-anvisning 271 med kontrolskema</li>
          <li>Forbindelse til jeres egen AI via MCP</li>
        </ul>
        <dl className="off-pris-andet">
          <div>
            <dt>Kontrollanter</dt>
            <dd>Gratis. Den, der kontrollerer jeres dokumenter, inviteres til sagen og kommenterer uden at betale.</dd>
          </div>
          <div>
            <dt>Større firmaer</dt>
            <dd>Firmaaftale efter antal brugere. Skriv til os, så finder vi en løsning, der passer.</dd>
          </div>
        </dl>
      </section>

      <section className="off-bredde off-sektion off-kontakt" id="kontakt" aria-labelledby="kontakt-titel">
        <div>
          <h2 id="kontakt-titel">Kontakt os</h2>
          <p className="off-intro">Skriv, hvis I vil prøve Structly, høre om en firmaaftale eller bare har et spørgsmål. Vi svarer på email.</p>
        </div>
        <Kontakt />
      </section>
    </>
  );
}
