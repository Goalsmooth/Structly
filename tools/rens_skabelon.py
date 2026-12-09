"""Gør en AFM/SBi 271-skabelon klar til Structly.

- Beholder skabelonens indhold (også eksempeltekst) og fjerner kun de gule SBi 271-vejledningsbokse (typografi Brdtekst2).
  Vejledningen gemmes i manifestet, så AI-agenten kan bruge den.
- Sætter indholdsfortegnelsen på en side for sig.
- Pakker hvert afsnit, der skal skrives, ind i et blok-felt (w:sdt) med tag "afsnit:<nr>", så editor og AI-agent kan skrive i det.
- Gør stamdatafelterne til tekstfelter (dato, revision, underskrifter), og erstatter IXXXX med {{Sagsnummer}}.
- Skriver en manifest-JSON med afsnit, titel og vejledning.

Brug: python rens_skabelon.py ind.docx ud.docx manifest.json KODE
"""
import copy, itertools, json, re, sys, zipfile
from lxml import etree

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
q = lambda t: f"{{{W}}}{t}"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
EKS = re.compile(r"^\[\s*eksempel\s*tekst\s*\]$", re.I)
OVERSKRIFT = {"Overskrift2": 1, "Overskrift3": 2, "Overskrift4": 3}
BEHOLD_LISTER = {"Referencer"}  # firmastandard, ikke eksempel
IDS = itertools.count(92000001)
STAMFELTER = {"Underskrift_Udført_af": "Placeholder_1", "Underskrift_Kontrolleret_af": "Placeholder_2", "Underskrift_Godkendt_af": "Placeholder_3"}


def tekst(el):
    return "".join(t.text or "" for t in el.iter(q("t"))).strip()


def stil(p):
    s = p.find(f"{q('pPr')}/{q('pStyle')}")
    return s.get(q("val")) if s is not None else ""


def har_billede(el):
    return el.find(f".//{q('drawing')}") is not None or el.find(f".//{q('pict')}") is not None


def run(txt, kursiv_graa=False):
    r = etree.Element(q("r"))
    if kursiv_graa:
        rpr = etree.SubElement(r, q("rPr"))
        etree.SubElement(rpr, q("i"))
        etree.SubElement(rpr, q("color")).set(q("val"), "7F7F7F")
    t = etree.SubElement(r, q("t")); t.text = txt; t.set(XML_SPACE, "preserve")
    return r


def blokfelt(tag, alias, indhold):
    sdt = etree.Element(q("sdt")); pr = etree.SubElement(sdt, q("sdtPr"))
    etree.SubElement(pr, q("alias")).set(q("val"), alias[:60])
    etree.SubElement(pr, q("tag")).set(q("val"), tag)
    etree.SubElement(pr, q("id")).set(q("val"), str(next(IDS)))
    c = etree.SubElement(sdt, q("sdtContent"))
    for p in indhold: c.append(p)
    return sdt


def vejledning_tekst(boks_tekster, titel):
    t = " ".join(boks_tekster).strip()
    if t.lower().startswith(titel.lower()):
        t = t[len(titel):].strip()
    return re.sub(r"\s+", " ", t)


def rens_body(body, kode):
    nr, manifest = [0, 0, 0], []
    born = list(body)
    # Del body i afsnit: overskrift + elementer indtil næste overskrift
    afsnit, aktuel = [], None
    for el in born:
        if el.tag == q("p") and stil(el) in OVERSKRIFT and tekst(el) and not tekst(el).startswith("Filnavn"):
            niv = OVERSKRIFT[stil(el)]
            nr[niv - 1] += 1
            for i in range(niv, 3): nr[i] = 0
            aktuel = {"h": el, "titel": tekst(el), "nr": ".".join(str(n) for n in nr[:niv]), "els": []}
            afsnit.append(aktuel)
        elif aktuel is not None and el.tag != q("sectPr"):
            aktuel["els"].append(el)

    for a in afsnit:
        els = a["els"]
        eksempel = any(e.tag == q("p") and EKS.match(tekst(e)) for e in els)
        bokse = [e for e in els if e.tag == q("p") and stil(e) == "Brdtekst2"]
        vejl = vejledning_tekst([tekst(b) for b in bokse], a["titel"])
        for b in bokse:
            body.remove(b)
        els = [e for e in els if e not in bokse]

        # Teksten fra overskriften frem til første tabel bliver afsnittets felt (uændret indhold)
        tekstblok = []
        for e in els:
            if e.tag != q("p"):
                break
            tekstblok.append(e)
        while tekstblok and not tekst(tekstblok[-1]) and not har_billede(tekstblok[-1]):
            tekstblok.pop()  # tomme linjer før tabellen bliver stående
        if not (vejl or any(tekst(e) or har_billede(e) for e in tekstblok)):
            continue  # overordnet overskrift uden egen tekst
        for e in tekstblok:
            body.remove(e)
        if not tekstblok:
            tekstblok = [etree.Element(q("p"))]
        udfyldt = any(tekst(e) for e in tekstblok)
        tag = f"afsnit:{a['nr']}"
        a["h"].addnext(blokfelt(tag, f"{a['nr']} {a['titel']}", tekstblok))
        manifest.append({"tag": tag, "nr": a["nr"], "titel": a["titel"], "vejledning": vejl, "har_tekst": udfyldt})
    return manifest


def sideskift_afsnit():
    """Et lille afsnit, der kun indeholder et sideskift."""
    p = etree.Element(q("p")); ppr = etree.SubElement(p, q("pPr"))
    sp = etree.SubElement(ppr, q("spacing")); sp.set(q("before"), "0"); sp.set(q("after"), "0"); sp.set(q("line"), "20"); sp.set(q("lineRule"), "exact")
    r = etree.SubElement(p, q("r")); etree.SubElement(r, q("br")).set(q("type"), "page")
    return p


def har_skift(el):
    """Sideskift eller sektionsskift i elementet."""
    return any(x.get(q("type")) == "page" for x in el.iter(q("br"))) or el.find(f".//{q('sectPr')}") is not None \
        or el.find(f".//{q('pageBreakBefore')}") is not None


def toc_paa_egen_side(body):
    """Indholdsfortegnelsen på en side for sig: sideskift før og efter, hvis der ikke allerede er et."""
    born = list(body)
    start = None
    for i, el in enumerate(born):
        gal = el.find(f".//{q('docPartGallery')}")
        instr = "".join(x.text or "" for x in el.iter(q("instrText")))
        if (el.tag == q("sdt") and gal is not None and gal.get(q("val")) == "Table of Contents") or "TOC \\" in instr:
            start = i
            break
    if start is None:
        return
    if start > 0 and tekst(born[start - 1]).lower().startswith("indholdsfortegnelse"):
        start -= 1
    # Før: kun hvis elementet lige før (forsidens sidste del) ikke allerede slutter med et skift
    forrige = born[start - 1] if start > 0 else None
    if forrige is not None and not har_skift(forrige) and not har_skift(born[start].find(f".//{q('p')}") if born[start].tag == q("sdt") else born[start]):
        born[start].addprevious(sideskift_afsnit())
    # Efter: før første overskrift efter indholdsfortegnelsen
    for j in range(start + 1, len(born)):
        el = born[j]
        if el.tag == q("p") and stil(el) in OVERSKRIFT and tekst(el):
            if not any(har_skift(e) for e in born[start + 1:j]) and not har_skift(el):
                el.addprevious(sideskift_afsnit())
            break


def stamfelter(root):
    for sdt in root.iter(q("sdt")):
        pr = sdt.find(q("sdtPr"))
        tag_el = pr.find(q("tag"))
        tag = tag_el.get(q("val")) if tag_el is not None else None
        # dato/dropdown -> almindeligt tekstfelt
        for t in ("date", "dropDownList", "comboBox"):
            el = pr.find(q(t))
            if el is not None:
                pr.remove(el)
                etree.SubElement(pr, q("text"))
                if tag is None and t == "date":
                    for nm, v in (("alias", "Revisionsdato"), ("tag", "Revisionsdato")):
                        etree.SubElement(pr, q(nm)).set(q("val"), v)
        if tag in STAMFELTER:
            tag_el.set(q("val"), STAMFELTER[tag])
            for t in ("richText",):
                el = pr.find(q(t))
                if el is not None: pr.remove(el)
            if pr.find(q("text")) is None:
                etree.SubElement(pr, q("text"))
    for t in root.iter(q("t")):
        if t.text and "IXXXX" in t.text:
            t.text = t.text.replace("IXXXX", "I{{Sagsnummer}}")


def main(src, dst, manifest_ud, kode):
    zin = zipfile.ZipFile(src)
    zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
    manifest = []
    for item in zin.infolist():
        data = zin.read(item.filename)
        if re.match(r"word/(document|header\d*|footer\d*)\.xml$", item.filename):
            root = etree.fromstring(data)
            if item.filename == "word/document.xml":
                manifest = rens_body(root.find(q("body")), kode)
                toc_paa_egen_side(root.find(q("body")))
            stamfelter(root)
            data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        zout.writestr(item, data)
    zout.close()
    json.dump({"kode": kode, "afsnit": manifest}, open(manifest_ud, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{kode}: {len(manifest)} afsnit")


if __name__ == "__main__":
    main(*sys.argv[1:5])
