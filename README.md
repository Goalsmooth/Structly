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
- Værktøjer: list_sager, opret_sag, hent_sag, opdater_stamdata, list_afsnit, skriv_afsnit.
- Alt agenten skriver gemmes som ny version med `kilde = 'ai'` og vises som AI-udkast i editoren.
- Kræver `SUPABASE_SERVICE_ROLE_KEY` som hemmelig miljøvariabel i Vercel.

## Vidensbase (Eurocode og BR18)
Siden "Vidensbase" (`/viden`) og MCP-værktøjerne `list_normer`, `soeg_eurocode`, `hent_afsnit`, `soeg_br18` og `hent_br18_side`.
- **Eurocodes**: brugeren uploader egne PDF'er. De ligger privat i bucket `viden` under `<ejer>/` og må aldrig committes (licenserede). Teksten læses med `unpdf`, deles op ved afsnitsoverskrifter (6.3.2.1, Annex B) og gemmes i `viden_afsnit` med norm, afsnit og side. Normens betegnelse læses fra forsiden og kan rettes.
- **BR18**: `src/lib/viden/br18.ts` henter kravsiderne fra forsiden af bygningsreglementet.dk plus siderne i `EKSTRA_SIDER` (nationale annekser, vejledninger til kap. 15) og indekserer PDF'erne. En ny PDF-adresse betyder ny tekst; afløste udgaver slettes. Kører hver nat via Vercel Cron (`/api/viden/br18`) og kan startes med "Hent BR18 nu".
- **Søgning**: Postgres-fritekst (engelsk + dansk), funktionen `soeg_viden`. Agenten slår selv op og henviser fx "DS/EN 1993-1-1, afsnit 6.3.2, s. 61".
- Opsætning: kør `supabase/migrations/0004_vidensbase.sql`, og sæt `CRON_SECRET` i Vercel (en lang tilfældig tekst).
- Skannede PDF'er uden tekstlag skal have OCR først.

## Skabeloner (fase 2)
Kilde: "Rapport skabeloner/Skabeloner". Renses med `tools/rens_skabelon.py` (beholder indholdet, fjerner kun de gule SBi 271-vejledningsbokse, sætter indholdsfortegnelsen på egen side og laver afsnitsfelter `afsnit:<nr>`) og derefter `tools/to_content_controls.py`. Afsnit og vejledning: `src/lib/skabeloner/<kode>.json`.

## Mangler (næste faser)
- CC beregnes automatisk: grænseværdier fra DS/INF 1990:2024, tabel 2 skal indtastes i `src/lib/klassifikation.ts`
- PDF/A via Gotenberg (LibreOffice) på egen server
- Roller, kontrolflow, kommentarer, CS-erklæringer, firmaprofil og logo
