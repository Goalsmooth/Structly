# Structly – designregler

Operate-tilstand: et roligt arbejdsværktøj. Målet er få klik og ingen tvivl om, hvad man skal gøre nu.

## Farver og skrift
- Baggrund `#f4f4f2`, flader `#fff`, tekst `#1d1f1e`, dæmpet `#5d625f`, linjer `#e3e4e1`.
- Én accent: blågrøn `#0f5f5a` (lys: `#e6f0ef`). Fejl/rød `#9b2c22`.
- Farve bruges kun til betydning og altid sammen med et ord (statusmærke).
- Skrift: Geist, 14 px brødtekst, overskrift 20 px. Tal i kolonner med `.num` (tabular-nums).

## Komponenter (src/components og globals.css)
- `.btn.primary`: udfyldt hovedknap. Højst én pr. skærm. Andre knapper er `.btn`.
- `.maerke` + `ok` | `afventer` | `fejl` (ingen = ikke startet): statusmærke med prik og ord.
- `Toast`: besked nederst, evt. med Fortryd. Bruges i stedet for "Er du sikker?".
- `UdgivKnap`: knap med panel til revisionsnote. Bruges i stedet for `window.prompt`.
- `ProfilMenu`: Vidensbase, AI-agent og Log ud. Topbaren holdes fri til det, man bruger hver dag.

## Regler
- Ingen `window.prompt` og ingen `window.confirm`. Brug panel eller Fortryd.
- Handlinger står ved det, de handler om (rækkens "…"-menu), ikke i separate menuer.
- Ingen tomme skærme: en tom liste siger, hvad man gør nu, med knappen lige dér.
- Hastighed: se reglerne om loading.tsx og klient-state i projektets noter (hvert klik giver synlig respons straks).

## Offentlig side (/, /eksempler, /pris)
- Persuade-tilstand: samme farver og Geist som appen, men større overskrifter (op til 72 px), 16 px brødtekst og mere luft. Styles ligger i `src/app/(offentlig)/offentlig.css` under `.off`, så appen ikke påvirkes.
- Tre faner som almindelige links, så hver fane har sin egen adresse. Loggede brugere sendes fra `/` direkte til `/sager`.
- Den ene farvede flade er afslutningen på forsiden. Funktioner vises som liste med de dokumentnumre, ingeniøren kender (A0, A1.1, B3.1.1.1), ikke som ens kort med ikoner.
- Videoerne ligger i `public/video/` (1280 px, komprimeret) med `preload="none"`, så intet hentes før afspil.
- Kontaktformularen gemmer i tabellen `henvendelser` (migration 0011) med service role.
