"""Gør {{Felt}}-pladsholdere i DOCX-skabeloner til indholdskontroller (w:sdt) med tag=Felt.
Samler først pladsholdere, der er delt over flere runs. Brug: python to_content_controls.py ind.docx ud.docx"""
import copy, itertools, re, sys, zipfile
from lxml import etree

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
q = lambda t: f"{{{W}}}{t}"
PH = re.compile(r"\{\{([A-Za-z_0-9]+)\}\}")
IDS = itertools.count(91000001)
PARTS = re.compile(r"word/(document|header\d*|footer\d*)\.xml$")

def merge_split(p):
    """Flyt tekst så hver pladsholder ligger i én w:t."""
    ts = [t for t in p.iter(q("t"))]
    full = "".join(t.text or "" for t in ts)
    for m in reversed(list(PH.finditer(full))):
        pos, owners = 0, []
        for t in ts:
            n = len(t.text or "")
            owners.append((t, pos, pos + n)); pos += n
        hit = [(t, a, b) for t, a, b in owners if a < m.end() and b > m.start()]
        if len(hit) < 2: continue
        first = hit[0]
        t0, a0, _ = first
        t0.text = (t0.text or "")[: m.start() - a0] + m.group(0) + (t0.text or "")[m.end() - a0 if m.end() - a0 <= len(t0.text or "") else len(t0.text or ""):]
        for t, a, b in hit[1:]:
            s = t.text or ""
            t.text = s[max(m.end() - a, 0):] if m.end() < b else ""
        ts = [t for t in p.iter(q("t"))]
        full = "".join(t.text or "" for t in ts)

def mk_run(rpr, text):
    r = etree.Element(q("r"))
    if rpr is not None:
        rpr = copy.deepcopy(rpr)
        for h in rpr.findall(q("highlight")): rpr.remove(h)  # felter skal ikke stå gult i det færdige dokument
        r.append(rpr)
    t = etree.SubElement(r, q("t")); t.text = text
    t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    return r

def wrap(root):
    n = 0
    for r in list(root.iter(q("r"))):
        t = r.find(q("t"))
        if t is None or not t.text or not PH.search(t.text) or r.getparent().tag == q("sdtContent"): continue
        if len(r.findall(q("t"))) > 1: continue
        rpr, parent, text = r.find(q("rPr")), r.getparent(), t.text
        new, last = [], 0
        for m in PH.finditer(text):
            if m.start() > last: new.append(mk_run(rpr, text[last:m.start()]))
            sdt = etree.Element(q("sdt")); pr = etree.SubElement(sdt, q("sdtPr"))
            etree.SubElement(pr, q("alias")).set(q("val"), m.group(1))
            etree.SubElement(pr, q("tag")).set(q("val"), m.group(1))
            etree.SubElement(pr, q("id")).set(q("val"), str(next(IDS)))
            etree.SubElement(pr, q("text"))
            etree.SubElement(sdt, q("sdtContent")).append(mk_run(rpr, m.group(0)))
            new.append(sdt); last = m.end(); n += 1
        if last < len(text): new.append(mk_run(rpr, text[last:]))
        i = parent.index(r); parent.remove(r)
        for k, e in enumerate(new): parent.insert(i + k, e)
    return n

def main(src, dst):
    zin = zipfile.ZipFile(src); zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED); total = 0
    for item in zin.infolist():
        data = zin.read(item.filename)
        if PARTS.match(item.filename):
            root = etree.fromstring(data)
            for p in root.iter(q("p")): merge_split(p)
            total += wrap(root)
            data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        zout.writestr(item, data)
    zout.close(); print(f"{dst}: {total} felter")

if __name__ == "__main__": main(*sys.argv[1:3])
