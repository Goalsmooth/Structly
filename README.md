# Structly

BR18-konstruktionsdokumentation: sager, stamdata og de 10 AFM-dokumenter (A1.1–B3.1.1), redigeret som rigtige Word-sider i browseren.

## Fase 1 (denne version)
- Login (Supabase Auth, email + adgangskode)
- Sager med stamdata: sag, konstruktionsparametre, CC/KK/EXC (forslag til KK og EXC), ansvarlige
- De 10 skabeloner i `public/templates/` med felter som Word-indholdskontroller (tag = feltnavn)
- Editor (ONLYOFFICE Docs) med rigtige Word-sider, tabeller, figurer, indholdsfortegnelse og sporede ændringer
- Stamdata flettes ind, hver gang et dokument åbnes, uden at overskrive tekst
- "Gem version" gemmer en låst DOCX-version i Supabase Storage; "Hent som Word" downloader

## Opsætning
1. `npm install`
2. Kopiér `.env.example` til `.env.local` og udfyld Supabase URL, publishable/anon key, `SUPABASE_SERVICE_ROLE_KEY`, `ONLYOFFICE_URL` og `ONLYOFFICE_JWT_SECRET`
3. Kør `supabase/migrations/0001_init.sql` i Supabase → SQL Editor
4. Supabase → Authentication → URL Configuration: sæt Site URL til appens adresse
5. `npm run dev`

## Skabeloner
Nye eller rettede skabeloner med `{{Felt}}`-pladsholdere konverteres til indholdskontroller:

    python tools/to_content_controls.py "AFM - X.docx" public/templates/X.docx

Felter: Sagsnavn, Sagsnummer, Adresse, Matrikel, Dato, CC, KK, EXC, AA, A–D, Placeholder_1–3 (udført/kontrolleret/godkendt), Certificeret, Certificeret_virksomhed.

## Editoren (ONLYOFFICE Docs)
Editoren kører på sin egen server (Document Server), ikke på Vercel. Den skal kunne nås via https.

    docker run -d --restart=always -p 80:80 -p 443:443 \
      -e JWT_SECRET=<lang tilfældig nøgle> \
      -e LETS_ENCRYPT_DOMAIN=docs.ditdomæne.dk -e LETS_ENCRYPT_MAIL=dig@firma.dk \
      -v /app/onlyoffice/data:/var/www/onlyoffice/Data \
      onlyoffice/documentserver

Server: mindst 4 GB RAM og 2 kerner (fx en VPS i EU). Sæt i Vercel `ONLYOFFICE_URL=https://docs.ditdomæne.dk` og `ONLYOFFICE_JWT_SECRET` = samme nøgle.

Sådan hænger det sammen (`src/components/DocEditor.tsx`, `src/app/api/onlyoffice/`):
- Ved åbning lægges den flettede DOCX i Storage under `_editor/`, og Document Server henter den via en signeret adresse.
- "Gem version" og "Hent som Word" beder editoren om den aktuelle DOCX (`downloadAs`) og gemmer den som før.
- Filerne i `_editor/` er midlertidige og kan slettes jævnligt.

Licens: Community-udgaven er gratis (AGPL, op til 20 samtidige forbindelser). Flere brugere eller eget brand kræver Developer-udgaven.

## AI-agent (MCP)
- Endpoint: `/api/mcp` (Streamable HTTP). Adgang med agentnøgle fra siden "AI-agent" (Bearer-header eller `?key=`).
- Værktøjer: list_sager, opret_sag, hent_sag, opdater_stamdata, list_afsnit, skriv_afsnit, vis_tegning, hent_stilforlaeg.
- Alt agenten skriver gemmes som ny version med `kilde = 'ai'` og vises som AI-udkast i editoren.
- Kræver `SUPABASE_SERVICE_ROLE_KEY` som hemmelig miljøvariabel i Vercel.

### Skrivestil og afsnitsmodel
- `skriv_afsnit` tager afsnittets `indhold` som blokke (`afsnit`, `liste`, `overskrift`, `tabel`, `formel`, `figur`) og en samlet `henvisninger`-liste. Det gamle tekstformat virker stadig.
- Dokumentmotoren (`src/lib/docx-afsnit.ts`) sætter al tekst på brødtekstens venstrekant (2 cm), laver punkt- og nummererede lister, Word-formler (OMML, `src/lib/formel.ts`) med formelnummer og symbolforklaring ("hvor …") og henvisningslisten nederst i afsnittet.
- `src/lib/skrivestil.ts` rummer skrivevejledningen, fast terminologi og forkortelser, normalisering af tal og enheder (decimalkomma, hårdt mellemrum før enheden, m^{2}) og kvalitetstjekket. Kildehenvisninger i brødteksten stopper skrivningen; øvrige fund returneres som advarsler. Ret listerne der for at justere stilen.
- Figurer og tabeller: PNG, JPG eller et udsnit af en PDF-tegning (`tegning.pdf#side=2&udsnit=10,20,60,70`, renderes med unpdf og `@napi-rs/canvas`). `vis_tegning` viser agenten siden med et gitter i %, så den kan vælge udsnittet. Figur- og tabeltekster får automatisk nummer som i skabelonerne (SEQ/STYLEREF-felter), og `{ref:id}` i teksten bliver en krydshenvisning; numrene regnes ud i `src/lib/docx-numre.ts` hver gang agenten skriver.
- Stilforlæg: upload egne rapporter i Vidensbase med kategorien "Stilforlæg / eksempelrapport" (eller "Tidligere sag"). Agenten henter uddrag med `hent_stilforlaeg` og efterligner tone og opbygning, men overfører aldrig tal eller forudsætninger.

## Vidensbase (baggrundsviden og BR18)
Siden "Vidensbase" (`/viden`) og MCP-værktøjerne `list_kilder`, `soeg_viden`, `hent_afsnit`, `soeg_br18` og `hent_br18_side`.
- **Eget materiale**: PDF, Word (.docx) og tekst (.txt, .md) med en kategori (Eurocode / norm, anvisning, tidligere sag, notat, produktblad, andet). Filerne ligger privat i bucket `viden` under `<ejer>/` og må aldrig committes (normer er licenserede). Teksten deles op ved overskrifter (6.3.2.1, Annex B, Word-overskrifter) og gemmes i `viden_afsnit` med kilde, afsnit og side. Normers betegnelse læses fra forsiden og kan rettes.
- **BR18**: `src/lib/viden/br18.ts` henter kravsiderne fra forsiden af bygningsreglementet.dk plus siderne i `EKSTRA_SIDER` (nationale annekser, vejledninger til kap. 15) og indekserer PDF'erne. En ny PDF-adresse betyder ny tekst; afløste udgaver slettes. Kører hver nat via Vercel Cron (`/api/viden/br18`), som også giver gammelt materiale embeddings, og kan startes med "Hent BR18 nu".
- **Søgning (RAG, hybrid)**: `soeg_viden` i Postgres lægger ordsøgning (engelsk + dansk) og semantisk søgning (embeddings i pgvector, cosinus) sammen med Reciprocal Rank Fusion. Embeddings laves med Voyage AI (`voyage-4`, 1024 dimensioner, flersproget) af teksten med kilde og afsnit foran. Uden `VOYAGE_API_KEY` bruges kun ordsøgning.
- Opsætning: kør `supabase/migrations/0004_vidensbase.sql`, og sæt i Vercel `CRON_SECRET` (lang tilfældig tekst) og `VOYAGE_API_KEY` (fra dashboard.voyageai.com; prøveadgang uden betalingskort er for langsom til mange dokumenter). Valgfrit: `VOYAGE_MODEL`, `VOYAGE_API_URL`.
- Skannede PDF'er uden tekstlag skal have OCR først.

## A0 Dokumentfortegnelse (levende dokumentliste)
Siden `/sager/[id]/dokumentliste`. Listen oprettes første gang ud fra A0-skabelonens opbygning og gemmes i `dokumentliste_poster`.
- **Automatisk**: rækker med en Structly-kode får dato (første udgivelse), revision, revisionsdato og "udsendt" fra `dokumentversioner`, og initialer fra sagens stamdata. "Udgiv rev." i editoren beder om en revisionsnote, som vises i historikken.
- **Redigerbar**: alle felter kan overstyres (tomt felt = automatisk). Eksterne dokumenter, overskrifter og rækkefølge styres i listen. Manuelle rækker og A0 selv får revisioner (`-`, A, B …) med note i `dokumentliste_historik`.
- **Tjek for mangler** efter konstruktionsklasse (BR18 kap. 28, §§ 496, 501–504), med fase (byggetilladelse, projektering, udførelse, aflevering). Reglerne står i `KRAV` i `src/lib/dokumentliste.ts`.
- **Eksport**: `/sager/[id]/dokumentfortegnelse` giver Excel i firmaets skabelon (XML redigeres direkte, så logo og afkrydsningsfelter bevares), `?format=docx` giver Word og `?format=pdf` en PDF konverteret af ONLYOFFICE (kræver `ONLYOFFICE_URL`).
- Opsætning: kør `supabase/migrations/0006_dokumentliste.sql`.

## Skabeloner (fase 2)
Kilde: "Rapport skabeloner/Skabeloner". Renses med `tools/rens_skabelon.py` (beholder indholdet, fjerner kun de gule SBi 271-vejledningsbokse, sætter indholdsfortegnelsen på egen side og laver afsnitsfelter `afsnit:<nr>`) og derefter `tools/to_content_controls.py`. Afsnit og vejledning: `src/lib/skabeloner/<kode>.json`.

## Firma, logo og brevpapir
Siden "Firma" (`/firma`, i profilmenuen). Hver bruger hører til ét firma (`firmaer`, `firma_medlemmer`); det oprettes automatisk første gang.
- **Skabelonerne er neutrale** (`tools/neutraliser_skabeloner.py`): logoer er pladsholderen "Firmalogo", adresse og sidefod er felterne Firmanavn, Firma_kort, Firmaadresse, Firmapostby, Firmatelefon, Firmaemail, Firmaweb og Firmasidefod, og overskrifternes farve er `1F3A5F`.
- **Ved fletning** (`udfyldFelter(buf, værdier, firma)` → `src/lib/brevpapir.ts`) byttes logoet ind (proportionerne bevares i pladsholderens ramme), farven skiftes, og firmafelterne udfyldes. Har firmaet uploadet brevpapir (DOCX), bruges dets sidehoved på forsiden og dets sidefod på alle sider (med billeder, typografier og "Side X af Y", hvis sidefoden mangler sidetal). Delene får faste navne (`header_firma1.xml` osv.), så fletningen kan gentages.
- Firmaet for en sag er sagsejerens firma (`firmaLayoutForSag`). A0 i Excel får logo og farve (`brugFirmaExcel`), og A0's firmaliste starter med firmaets navn og forkortelse.
- Filerne ligger i den private bucket `firma` under `<firma-id>/`. Browseren lægger filer op med en signeret adresse; serveren gemmer logoet som PNG.
- Opsætning: kør `supabase/migrations/0012_firma.sql`.

## Sagens stifinder
Når en sag åbnes, vises sagens faste mappestruktur (`src/lib/mappestruktur.ts`) som i Windows Stifinder (`src/app/sager/[id]/Stifinder.tsx`).
- Adresselinje med brødkrummesti og "Op"-knap. Mappen står i adressen (`?mappe=…`), så tilbage-knappen og links virker.
- Dokumenterne (A1.1, A2.1 …) ligger automatisk i deres mappe med status (AI-udkast, version, revision). Ikke startede dokumenter genereres fra skabelonen med sagens stamdata, når de åbnes. Udgivne revisioner vises i X1 - Aflevering.
- Upload med knap eller træk og slip af filer og hele mapper (indholdet lægges i målmappen). Træk en fil ind på en mappe for at flytte den.
- Højreklik eller "…": forhåndsvis (PDF og billeder), hent, omdøb, flyt og slet (med bekræftelse). Tastatur: Menu-tasten eller Shift+F10.
- Stamdata ligger på `/sager/[id]/stamdata`. `/sager/[id]/filer` sender videre til stifinderen.
- Ikoner: Phosphor (`@phosphor-icons/react`), regular-vægt.

## Mangler (næste faser)
- CC beregnes automatisk: grænseværdier fra DS/INF 1990:2024, tabel 2 skal indtastes i `src/lib/klassifikation.ts`
- PDF/A via Gotenberg (LibreOffice) på egen server
- Roller, kontrolflow, kommentarer, CS-erklæringer, firmaprofil og logo

## Kontrolforløb (SBi 271): udførende og uafhængig kontrollant
Siden `/sager/[id]/kontrol`. Samme skærm for begge roller; rollen afgør, hvad man kan.
- **Roller pr. sag** (`sag_medlemmer`): ejeren er altid udførende. "Personer" på sagen inviterer med email som udførende eller uafhængig kontrollant. Har personen ingen konto, vises et link (`/login?opret=1&email=…`), og adgangen kobles automatisk ved første login. Kontrollanten ser kun de låste kontroludgaver og kan ikke åbne editoren eller arbejdsversioner.
- **Udgiv til kontrol** (stifinderen eller kontrolsiden): nye og ændrede dokumenter er forvalgt. Hvert dokument låses som PDF (Structly-dokumenter med stamdata via ONLYOFFICE `/converter`, uploadede PDF'er direkte, Word/Excel konverteres) i `<sag>/kontrol/<kontrol>/`. Ét dokument pr. kald (`/sager/[id]/kontrol/laas`).
- **Kontrollanten** markerer tekst (eller trækker et område på tegninger) og skriver kommentaren med alvorlighed (skal rettes, bør overvejes, spørgsmål). Dokument, afsnit (fra skabelonens afsnit eller nummererede overskrifter) og side registreres automatisk. ID følger kontrolskemaets serier (G.001, A.001, A.200 …, se `serieFor` i `src/lib/kontrol-felles.ts`). "Afslut runde" sender til de udførende; når alle punkter er lukket, bliver knappen "Godkend kontrol".
- **De udførende** svarer "Rettet" eller "Ikke enig" ved hver kommentar, retter i editoren og trykker "Send tilbage til kontrol". Kun ændrede dokumenter låses som ny udgave, og kontrollanten ser ændringerne markeret (linjer, der ikke fandtes i forrige udgave) og kun de punkter, der venter på vurdering.
- **Kontrolskemaet** (B3.1.1.1 Bilag – Kontrolskema) udfyldes automatisk efter hver runde og gemmes som ny version i mappen B3.1.1; ved godkendelse udgives det som revision og kommer dermed på A0. Udfyldningen (`src/lib/kontrolskema.ts`) finder tabellerne ud fra overskrifterne "Kontrollerede dokumenter" og "Kontrollantens kommentar", så firmaets egen skabelon kan lægges i `public/templates/B3.1.1.1.docx` uden kodeændringer.
- **Notifikationer** i platformen: klokken i topbjælken og "Til mig" øverst på forsiden (det, man skal handle på nu).
- **AI-forslag**: MCP-værktøjerne `list_kontrolkommentarer` og `foreslaa_svar`. Forslaget vises ved kommentaren med "Brug forslaget".
- Opsætning: kør `supabase/migrations/0010_kontrol.sql` (kun tilføjelser).
