"""Gør skabelonerne i public/templates neutrale, så de kan bruges af ethvert firma.

Fjerner AFM's logo, adresse, sidefod, farve og underskrift og indsætter i stedet felter, som Structly udfylder
med firmaets profil (src/lib/firma.ts), hver gang et dokument åbnes:

- Logoer i sidehoveder bliver til en pladsholder med navnet "Firmalogo" (byttes med firmaets logo).
- Adressen på forsiden bliver til felterne Firmaadresse, Firmapostby, Firmatelefon, Firmaemail og Firmaweb.
- Teksten i sidefoden bliver til feltet Firmasidefod. Den dekorative grafik i sidefoden fjernes.
- "AFM RI" bliver til feltet Firma_kort og "AFM Rådgivende Ingeniører A/S" til feltet Firmanavn.
- Firmafarven (bordeaux 7D0A29 m.fl.) skiftes til en neutral farve (FARVE), som byttes med firmaets farve.
- Underskrifterne under "Udført af", "Kontrolleret af" og "Godkendt af" bliver til tomme pladsholdere.
- A0.xlsx: logo og sidefodsgrafik byttes med pladsholdere, og AFM-teksterne fjernes.

Brug: python tools/neutraliser_skabeloner.py public/templates
Scriptet kan køres flere gange; allerede neutrale skabeloner ændres ikke yderligere.
"""
import io, os, re, sys, zipfile
from lxml import etree
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from to_content_controls import merge_split, wrap  # noqa: E402

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture"
PR = "http://schemas.openxmlformats.org/package/2006/relationships"
q = lambda ns, t: f"{{{ns}}}{t}"
w = lambda t: q(W, t)

AFM_FARVER = ("7D0A29", "7D0A28", "800000")  # AFM's bordeaux i overskrifter og sidehoved
FARVE = "1F3A5F"  # neutral standardfarve; skal svare til STANDARD_FARVE i src/lib/firma.ts

NAVN = re.compile(r"AFM\s*Rådgivende\s*ingeniører\s*A\s*/\s*S|AFM\s*Rådgivende\s*ingeniører", re.I)
KORT = re.compile(r"\bAFM\s*RI\b")
ADRESSE = re.compile(r"Håndværkervænget\s*9,?\s*3400\s*Hillerød")
SIDEFOD = re.compile(r"AFM|afmconsult|Håndværkervænget", re.I)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


# ---------- billeder ----------

def logo_pladsholder() -> bytes:
    """Lys grå boks med teksten "Jeres logo" i samme format som AFM-logoet (ca. 0,94 : 1)."""
    im = Image.new("RGB", (470, 500), (238, 241, 245))
    d = ImageDraw.Draw(im)
    for i in range(0, 470, 24):
        d.line([(i, 4), (i + 12, 4)], fill=(150, 160, 175), width=4)
        d.line([(i, 495), (i + 12, 495)], fill=(150, 160, 175), width=4)
    for i in range(0, 500, 24):
        d.line([(4, i), (4, i + 12)], fill=(150, 160, 175), width=4)
        d.line([(465, i), (465, i + 12)], fill=(150, 160, 175), width=4)
    f = ImageFont.truetype(FONT, 54)
    for y, t in ((190, "Jeres"), (260, "logo")):
        bw = d.textlength(t, font=f)
        d.text(((470 - bw) / 2, y), t, font=f, fill=(110, 120, 135))
    b = io.BytesIO(); im.save(b, "PNG", optimize=True); return b.getvalue()


def gennemsigtig() -> bytes:
    b = io.BytesIO(); Image.new("RGBA", (1, 1), (0, 0, 0, 0)).save(b, "PNG"); return b.getvalue()


def underskrift(kilde: bytes, tekst: str) -> bytes:
    """Pladsholderen "Indsæt underskrift" med en ny undertekst, fx "(Godkendt af)"."""
    im = Image.open(io.BytesIO(kilde)).convert("RGB")
    d = ImageDraw.Draw(im)
    bg = im.getpixel((60, im.height - 60))
    # Underteksten står i nederste femtedel; mal den over og skriv den nye.
    d.rectangle([40, int(im.height * 0.78), im.width - 40, int(im.height * 0.92)], fill=bg)
    f = ImageFont.truetype(FONT, int(im.height * 0.07))
    bw = d.textlength(tekst, font=f)
    d.text(((im.width - bw) / 2, int(im.height * 0.79)), tekst, font=f, fill=(95, 105, 120))
    b = io.BytesIO(); im.save(b, "PNG", optimize=True); return b.getvalue()


# ---------- tekst ----------

def erstat_i_afsnit(p, regex, ny):
    """Erstatter regex med ny i et afsnit, også når teksten er delt over flere runs. Returnerer antal."""
    n = 0
    while True:
        ts = [t for t in p.iter(w("t"))]
        full = "".join(t.text or "" for t in ts)
        m = regex.search(full)
        if not m:
            return n
        pos, sat = 0, False
        for t in ts:
            s = t.text or ""
            a, b = pos, pos + len(s)
            pos = b
            if b <= m.start() or a >= m.end():
                continue
            fra, til = max(m.start() - a, 0), min(m.end() - a, len(s))
            t.text = s[:fra] + ("" if sat else ny) + s[til:]
            t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
            sat = True
        n += 1


def afsnit_tekst(p):
    return "".join(t.text or "" for t in p.iter(w("t")))


def saet_afsnit_tekst(p, tekst):
    """Erstatter afsnittets indhold (runs, hyperlinks, felter) med én run med tekst og første runs formatering."""
    rpr = next((r.find(w("rPr")) for r in p.iter(w("r")) if r.find(w("t")) is not None), None)
    for c in list(p):
        if c.tag != w("pPr"):
            p.remove(c)
    r = etree.SubElement(p, w("r"))
    if rpr is not None:
        r.append(rpr)
    t = etree.SubElement(r, w("t")); t.text = tekst
    t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")


# ---------- dele ----------

def rels(zin, part):
    d, f = os.path.split(part)
    navn = f"{d}/_rels/{f}.rels"
    return navn, (etree.fromstring(zin.read(navn)) if navn in zin.namelist() else None)


def mål(rels_root, rid):
    for rel in rels_root:
        if rel.get("Id") == rid:
            return rel.get("Target")


def header_typer(doc_root, doc_rels):
    """{'word/header2.xml': {'first'}, ...} ud fra sectPr i document.xml."""
    typer = {}
    for ref in list(doc_root.iter(w("headerReference"))) + list(doc_root.iter(w("footerReference"))):
        t = mål(doc_rels, ref.get(q(R, "id")))
        typer.setdefault("word/" + t, set()).add(ref.get(w("type")))
    return typer


def neutral_logo(root, prels, ud_filer, logo):
    """Gør alle billeder i et sidehoved til pladsholderen "Firmalogo" (PNG uden SVG-udgave)."""
    n = 0
    for docpr in root.iter(q(WP, "docPr")):
        docpr.set("name", "Firmalogo"); docpr.set("descr", "Firmalogo")
        n += 1
    for blip in root.iter(q(A, "blip")):
        for ext in blip.findall(q(A, "extLst")):
            blip.remove(ext)  # SVG-udgaven af AFM-logoet
        rid = blip.get(q(R, "embed"))
        t = mål(prels, rid)
        if t:
            ud_filer["word/" + t] = logo
    for c in root.iter(q(PIC, "cNvPr")):
        c.set("name", "Firmalogo.png")
    return n


def fjern_tegninger(root):
    for dr in list(root.iter(w("drawing"))):
        r = dr.getparent()
        r.getparent().remove(r)


def fjern_hyperlinks(root):
    for h in list(root.iter(w("hyperlink"))):
        parent = h.getparent(); i = parent.index(h)
        for c in list(h):
            parent.insert(i, c); i += 1
        parent.remove(h)


def forside_adresse(root):
    """Adresseblokken på forsiden (afsnit med AFM's adresse) bliver til firmafelter."""
    felter = ["{{Firmaadresse}}", "{{Firmapostby}}", "{{Firmatelefon}}", "{{Firmaemail}}", "{{Firmaweb}}"]
    ps = [p for p in root.iter(w("p")) if re.search(r"Håndværkervænget|Hillerød|Telefon|afmconsult", afsnit_tekst(p))]
    if not ps:
        return
    for p, f in zip(ps, felter):
        saet_afsnit_tekst(p, f)
    for p in ps[len(felter):]:
        p.getparent().remove(p)


def sidefod(root):
    for p in root.iter(w("p")):
        if SIDEFOD.search(afsnit_tekst(p)):
            saet_afsnit_tekst(p, "{{Firmasidefod}}")


def docx(sti, logo, sig_godkendt):
    zin = zipfile.ZipFile(sti)
    navne = zin.namelist()
    ud = {}
    doc_rels = etree.fromstring(zin.read("word/_rels/document.xml.rels"))
    doc_root = etree.fromstring(zin.read("word/document.xml"))
    typer = header_typer(doc_root, doc_rels)
    fjernede_rels = {}

    for navn in navne:
        if not re.match(r"word/(document|header\d*|footer\d*)\.xml$", navn):
            continue
        root = doc_root if navn == "word/document.xml" else etree.fromstring(zin.read(navn))
        rnavn, prels = rels(zin, navn)
        if "/header" in navn:
            neutral_logo(root, prels, ud, logo)
            if "first" in typer.get(navn, set()):
                forside_adresse(root)
            fjern_hyperlinks(root)
        elif "/footer" in navn:
            fjern_tegninger(root)
            fjern_hyperlinks(root)
            sidefod(root)
        for p in root.iter(w("p")):
            erstat_i_afsnit(p, ADRESSE, "{{Firmaadresse}}, {{Firmapostby}}")
            erstat_i_afsnit(p, NAVN, "{{Firmanavn}}")
            erstat_i_afsnit(p, KORT, "{{Firma_kort}}")
        for p in root.iter(w("p")):
            merge_split(p)
        wrap(root)
        if prels is not None and navn != "word/document.xml":
            # Fjern relationer til billeder og links, der ikke længere bruges.
            brugt = set(re.findall(r'r:(?:id|embed|link)="([^"]+)"', etree.tostring(root).decode()))
            for rel in list(prels):
                if rel.get("Id") not in brugt:
                    prels.remove(rel)
            fjernede_rels[rnavn] = etree.tostring(prels, xml_declaration=True, encoding="UTF-8", standalone=True)
        ud[navn] = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)

    # Underskrifter: Placeholder_1–3 skal vise tomme pladsholdere. Godkendt af var en rigtig underskrift.
    xml = ud["word/document.xml"].decode()
    for tag in ("Placeholder_1", "Placeholder_2", "Placeholder_3"):
        i = xml.find(f'w:tag w:val="{tag}"')
        if i < 0:
            continue
        j, k = xml.rfind("<w:sdt>", 0, i), xml.find("</w:sdt>", i)
        rid = re.search(r'r:embed="([^"]+)"', xml[j:k])
        if rid and tag == "Placeholder_3":
            ud["word/" + mål(doc_rels, rid.group(1))] = sig_godkendt
    xml = re.sub(r'(<pic:cNvPr id="\d+" name=")(?:Andreas|Emilie|Ergin)\.png"', r'\1Underskrift.png"', xml)
    ud["word/document.xml"] = xml.encode()

    # Farve, firma i dokumentegenskaber
    for navn in navne:
        if re.match(r"word/(document|styles|numbering|header\d*|footer\d*)\.xml$|word/theme/theme\d*\.xml$", navn):
            data = ud.get(navn, zin.read(navn))
            ny = data
            for f in AFM_FARVER:
                ny = ny.replace(f'"{f}"'.encode(), f'"{FARVE}"'.encode()).replace(f'"{f.lower()}"'.encode(), f'"{FARVE}"'.encode())
            if ny != data:
                ud[navn] = ny
    if "docProps/app.xml" in navne:
        ud["docProps/app.xml"] = re.sub(rb"<Company>[^<]*</Company>", b"<Company></Company>", zin.read("docProps/app.xml"))
    if "docProps/core.xml" in navne:
        c = zin.read("docProps/core.xml")
        c = re.sub(rb"(<dc:creator>)[^<]*(</dc:creator>)", rb"\1Structly\2", c)
        c = re.sub(rb"(<cp:lastModifiedBy>)[^<]*(</cp:lastModifiedBy>)", rb"\1Structly\2", c)
        ud["docProps/core.xml"] = c
    ud.update(fjernede_rels)
    skriv(sti, zin, ud)


def xlsx(sti, logo):
    zin = zipfile.ZipFile(sti)
    ud = {}
    tom = gennemsigtig()
    for navn in zin.namelist():
        if re.match(r"xl/drawings/_rels/vmlDrawing\d+\.vml\.rels$", navn):
            vml = zin.read(navn.replace("_rels/", "").replace(".rels", "")).decode()
            for rel in etree.fromstring(zin.read(navn)):
                rid, t = rel.get("Id"), rel.get("Target")
                # Find skyggens id: logoer står i venstre/højre side (LH, RH, RHFIRST …), grafik i midten (CF, CH).
                m = re.search(r'<v:shape id="(\w+)"[^>]*>\s*<v:imagedata o:relid="%s"' % rid, vml)
                felt = m.group(1) if m else ""
                ud["xl/" + t.replace("../", "")] = tom if felt.startswith("C") else logo
            ud[navn.replace("_rels/", "").replace(".rels", "")] = re.sub(
                r'(<v:shape id="(?:L|R)\w*"[^>]*style=\'[^\']*?)width:[\d.]+pt;\s*height:[\d.]+pt',
                r"\1width:70.5pt;height:75pt", vml).replace('o:title="Forside logo"', 'o:title="Firmalogo"').encode()
        if navn == "xl/styles.xml":
            st = zin.read(navn).decode()
            for f in AFM_FARVER:
                st = st.replace(f'"FF{f}"', f'"FF{FARVE}"')
            ud[navn] = st.encode()
        if navn == "xl/sharedStrings.xml":
            s = zin.read(navn).decode()
            s = NAVN.sub("Firmanavn", s)
            s = KORT.sub("Firma", s)
            ud[navn] = s.encode()
    skriv(sti, zin, ud)


def brugte_medier(zin, ud):
    """Mediefiler, som en relation stadig peger på. Resten (fx AFM's logo som SVG) fjernes fra filen."""
    brugt = set()
    for navn in zin.namelist():
        if not navn.endswith(".rels"):
            continue
        rel_root = etree.fromstring(ud.get(navn, zin.read(navn)))
        mappe = os.path.dirname(os.path.dirname(navn))
        for rel in rel_root:
            if rel.get("TargetMode") == "External":
                continue
            brugt.add(os.path.normpath(os.path.join(mappe, rel.get("Target"))).replace("\\", "/"))
    return brugt


def skriv(sti, zin, ud):
    tmp = sti + ".tmp"
    brugt = brugte_medier(zin, ud)
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if "/media/" in item.filename and item.filename not in brugt:
                continue
            zout.writestr(item, ud.get(item.filename, zin.read(item.filename)))
    zin.close()
    os.replace(tmp, sti)


def main(mappe):
    logo = logo_pladsholder()
    with zipfile.ZipFile(os.path.join(mappe, "A1.1.docx")) as z:
        kilde = z.read("word/media/image2.png")  # pladsholderen "Indsæt underskrift (Kontrolleret af)"
    sig = underskrift(kilde, "(Godkendt af)")
    for f in sorted(os.listdir(mappe)):
        sti = os.path.join(mappe, f)
        if f.endswith(".docx"):
            docx(sti, logo, sig)
        elif f.endswith(".xlsx"):
            xlsx(sti, logo)
        print("neutral:", f)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "public/templates")
