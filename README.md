# Structly

BR18-konstruktionsdokumentation: sager, stamdata og de 10 AFM-dokumenter (A1.1–B3.1.1), redigeret som rigtige Word-sider i browseren.

## Fase 1 (denne version)
- Login (Supabase Auth, email + adgangskode)
- Sager med stamdata: sag, konstruktionsparametre, CC/KK/EXC (forslag til KK og EXC), ansvarlige
- De 10 skabeloner i `public/templates/` med felter som Word-indholdskontroller (tag = feltnavn)
- Editor (SuperDoc) med A4-sider, sidehoved/-fod og værktøjslinje
- Stamdata flettes ind, hver gang et dokument åbnes, uden at overskrive tekst
- "Gem version" gemmer en låst DOCX-version i Supabase Storage; "Hent som Word" downloader

## Opsætning
1. `npm install` (kopierer SuperDoc til `public/vendor` via postinstall)
2. Kopiér `.env.example` til `.env.local` og udfyld Supabase URL og publishable/anon key
3. Kør `supabase/migrations/0001_init.sql` i Supabase → SQL Editor
4. Supabase → Authentication → URL Configuration: sæt Site URL til appens adresse
5. `npm run dev`

## Skabeloner
Nye eller rettede skabeloner med `{{Felt}}`-pladsholdere konverteres til indholdskontroller:

    python tools/to_content_controls.py "AFM - X.docx" public/templates/X.docx

Felter: Sagsnavn, Sagsnummer, Adresse, Matrikel, Dato, CC, KK, EXC, AA, A–D, Placeholder_1–3 (udført/kontrolleret/godkendt), Certificeret, Certificeret_virksomhed.

## Licens på editoren
SuperDoc (AGPL) + `@superdoc/docx-engine` (proprietær). Gratis til udvikling og test. Produktion/kommerciel brug kræver SuperDoc Business-licens. Editoren er pakket ind i `src/components/DocEditor.tsx`, så den kan udskiftes.

## AI-agent (MCP)
- Endpoint: `/api/mcp` (Streamable HTTP). Adgang med agentnøgle fra siden "AI-agent" (Bearer-header eller `?key=`).
- Værktøjer: list_sager, opret_sag, hent_sag, opdater_stamdata, list_afsnit, skriv_afsnit.
- Alt agenten skriver gemmes som ny version med `kilde = 'ai'` og vises som AI-udkast i editoren.
- Kræver `SUPABASE_SERVICE_ROLE_KEY` som hemmelig miljøvariabel i Vercel.

## Skabeloner (fase 2)
Kilde: "Rapport skabeloner/Skabeloner". Renses med `tools/rens_skabelon.py` (beholder indholdet, fjerner kun de gule SBi 271-vejledningsbokse, sætter indholdsfortegnelsen på egen side og laver afsnitsfelter `afsnit:<nr>`) og derefter `tools/to_content_controls.py`. Afsnit og vejledning: `src/lib/skabeloner/<kode>.json`.

## Mangler (næste faser)
- CC beregnes automatisk: grænseværdier fra DS/INF 1990:2024, tabel 2 skal indtastes i `src/lib/klassifikation.ts`
- PDF/A via Gotenberg (LibreOffice) på egen server
- Roller, kontrolflow, kommentarer, CS-erklæringer, firmaprofil og logo
