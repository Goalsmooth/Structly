import type { Metadata } from 'next';
import Link from 'next/link';
import { Video } from '../Video';

export const metadata: Metadata = { title: 'Eksempler – Structly' };

export default function Eksempler() {
  return (
    <>
      <section className="off-bredde off-sidehoved">
        <h1>Sådan bruges Structly</h1>
        <p className="off-intro">Tre almindelige forløb, vist i programmet med en eksempelsag.</p>
      </section>

      <section className="off-bredde off-eksempel" aria-labelledby="eks-udkast">
        <div className="off-eksempel-tekst">
          <h2 id="eks-udkast">Fra ny sag til udkast</h2>
          <p>Et kontorhus i tre etager med betonelementer og huldæk. AI-agenten læser tegningerne, finder højder og spænd og foreslår konsekvensklasse og konstruktionsklasse, før den skriver.</p>
          <ol>
            <li>Opret sagen og læg tegningerne ind.</li>
            <li>Bed AI-agenten om udkast til dokumenterne.</li>
            <li>Svar på agentens spørgsmål, fx om CC2 / KK2.</li>
            <li>Læs udkastet igennem og markér det som gennemlæst.</li>
          </ol>
        </div>
        <Video navn="structly-ny-sag-og-ai-agent" titel="Fra ny sag til udkast (58 sekunder)" />
      </section>

      <section className="off-bredde off-eksempel" aria-labelledby="eks-kontrol">
        <div className="off-eksempel-tekst">
          <h2 id="eks-kontrol">Kontrol efter SBi&#8209;anvisning 271</h2>
          <p>Udførende og kontrollant arbejder i samme sag. Dokumenterne låses som kontroludgave, og hver kommentar får et svar, før runden lukkes.</p>
          <ol>
            <li>Udgiv dokumenterne og send dem til kontrol.</li>
            <li>Kontrollanten markerer tekst og kommenterer.</li>
            <li>Den udførende svarer, eventuelt med et AI-forslag.</li>
            <li>Kontrollanten godkender, og kontrolskemaet udfyldes.</li>
          </ol>
        </div>
        <Video navn="structly-kontrolforloeb" titel="Kontrolforløb efter SBi-anvisning 271 (52 sekunder)" />
      </section>

      <section className="off-bredde off-eksempel" aria-labelledby="eks-mcp">
        <div className="off-eksempel-tekst">
          <h2 id="eks-mcp">Med jeres egen AI</h2>
          <p>Bruger I allerede en AI-assistent, kan den forbindes til Structly via MCP. Den kan se sagerne og tegningerne, slå op i vidensbasen og BR18 og skrive afsnit direkte i dokumentet.</p>
          <ol>
            <li>Opret en nøgle under AI-agent i Structly.</li>
            <li>Tilføj Structly som forbindelse i jeres AI-assistent.</li>
            <li>Arbejd med sagen i samtalen. Det, den skriver, lander som AI-udkast i Structly.</li>
          </ol>
        </div>
        <div className="off-boks">
          <p className="off-boks-titel">Det kan jeres AI gøre i Structly</p>
          <ul>
            <li>Hente sager og stamdata</li>
            <li>Se tegningerne</li>
            <li>Søge i vidensbasen og BR18</li>
            <li>Skrive afsnit i jeres skabelon</li>
            <li>Foreslå svar på kontrolkommentarer</li>
          </ul>
        </div>
      </section>

      <section className="off-bredde off-sektion off-center">
        <p className="off-intro">Vil I se det på jeres egen sag?</p>
        <Link href="/pris#kontakt" className="off-knap primaer">Kontakt os</Link>
      </section>
    </>
  );
}
