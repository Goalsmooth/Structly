import Link from 'next/link';
import { Video } from './Video';

const FUNKTIONER = [
  {
    titel: 'Udkast i jeres egne skabeloner',
    tekst: 'Structly skriver direkte i firmaets Word-skabeloner og i den faglige rapportstil, I plejer at bruge. Mangler en oplysning, spørger AI-agenten i stedet for at gætte.',
    dok: ['A1.1', 'B1.1'],
  },
  {
    titel: 'Vidensbase med Eurocodes og BR18',
    tekst: 'Agenten slår op i jeres eget materiale og i BR18, før den skriver. Kilderne samles nederst i hvert afsnit, så de er lette at efterprøve.',
    dok: ['DS/EN', 'BR18'],
  },
  {
    titel: 'Filerne ligger det rigtige sted',
    tekst: 'Sagens filer står i en mappestruktur som i Stifinder, og nye dokumenter lægger sig selv i den rigtige mappe.',
    dok: ['A3'],
  },
  {
    titel: 'Dokumentfortegnelse, der følger med',
    tekst: 'A0 opdateres med dokumenter, revisioner og udsendelser, efterhånden som sagen skrider frem, og kan hentes som Excel.',
    dok: ['A0'],
  },
  {
    titel: 'Kontrol efter SBi-anvisning 271',
    tekst: 'Send til uafhængig kontrol i samme program. Kontrollanten kommenterer, I svarer med hjælp fra AI-forslag, og kontrolskemaet udfyldes automatisk. Det er gratis for kontrollanten.',
    dok: ['B3.1.1.1'],
  },
  {
    titel: 'Brug jeres egen AI',
    tekst: 'Forbind Claude eller en anden AI-assistent via MCP, og arbejd med sagen i det værktøj, I allerede bruger.',
    dok: ['MCP'],
  },
];

export default function Forside() {
  return (
    <>
      <section className="off-bredde off-helt">
        <h1>Mindre skrivearbejde.<br />Mere ingeniørarbejde.</h1>
        <p className="off-intro">
          Structly skriver udkast til den statiske dokumentation efter BR18 og SBi-anvisning 271. Du gennemlæser, retter og godkender.
        </p>
        <div className="off-handlinger">
          <Link href="/pris#kontakt" className="off-knap primaer">Prøv gratis i 3 måneder</Link>
          <Link href="/eksempler" className="off-knap">Se eksempler</Link>
        </div>
        <Video navn="structly-ny-sag-og-ai-agent" titel="Fra ny sag til AI-udkast i Structly (58 sekunder)" />
      </section>

      <section className="off-bredde off-sektion" aria-labelledby="funktioner">
        <h2 id="funktioner">Det hele samlet ét sted</h2>
        <ul className="off-liste">
          {FUNKTIONER.map((f) => (
            <li key={f.titel}>
              <span className="off-dok" aria-hidden="true">{f.dok.map((d) => <span key={d}>{d}</span>)}</span>
              <h3>{f.titel}</h3>
              <p>{f.tekst}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="off-bredde off-sektion" aria-labelledby="forloeb">
        <h2 id="forloeb">Sådan foregår det</h2>
        <ol className="off-trin">
          <li><strong>Opret sagen</strong> og læg tegningsmaterialet ind.</li>
          <li><strong>AI-agenten læser materialet</strong>, stiller spørgsmål og skriver udkast til dokumenterne.</li>
          <li><strong>Du gennemlæser og godkender</strong>, udgiver og sender til kontrol.</li>
        </ol>
      </section>

      <section className="off-afslut">
        <div className="off-bredde">
          <p className="off-afslut-tekst">Structly gør forarbejdet.<br />Du gør det færdigt.</p>
          <Link href="/pris#kontakt" className="off-knap lys">Prøv gratis i 3 måneder</Link>
        </div>
      </section>
    </>
  );
}
