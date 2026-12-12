// Billeder fra sagens filer: mål på PNG/JPG og udklip af en side i en PDF-tegning.
import 'server-only';

export type Udsnit = [number, number, number, number]; // venstre, top, højre, bund i % af siden

/** Figurspecifikation: "tegning.pdf#side=2&udsnit=10,20,60,70" -> fil, side og udsnit. */
export function laesSpec(spec: string): { fil: string; side: number; udsnit: Udsnit | null } {
  const [fil, frag = ''] = spec.split('#');
  const p = new URLSearchParams(frag);
  const u = p.get('udsnit')?.split(',').map(Number);
  const udsnit = u?.length === 4 && u.every((x) => Number.isFinite(x) && x >= 0 && x <= 100) && u[2] > u[0] && u[3] > u[1] ? (u as Udsnit) : null;
  return { fil: fil.trim(), side: Math.max(1, Number(p.get('side')) || 1), udsnit };
}

export function billedtype(b: Uint8Array): 'png' | 'jpeg' | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  return null;
}

const lerred = () => import('@napi-rs/canvas');

/** Renderer en PDF-side som PNG, eventuelt kun et udsnit. Opløsningen vælges, så udsnittet bliver ca. `bredde` px bredt. */
export async function pdfSomPng(pdf: Uint8Array, side: number, udsnit: Udsnit | null, bredde = 2400, gitter = false): Promise<{ png: Uint8Array; sider: number }> {
  const { getDocumentProxy, renderPageAsImage } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const sider = doc.numPages;
  if (side > sider) throw new Error(`PDF'en har kun ${sider} side(r).`);
  const andel = udsnit ? (udsnit[2] - udsnit[0]) / 100 : 1;
  const fuld = Math.min(9000, Math.round(bredde / andel));
  const billede = await renderPageAsImage(doc, side, { canvasImport: lerred, width: fuld });
  const { createCanvas, loadImage } = await lerred();
  const img = await loadImage(Buffer.from(billede));
  const [x0, y0, x1, y1] = udsnit ?? [0, 0, 100, 100];
  const sx = Math.round((img.width * x0) / 100), sy = Math.round((img.height * y0) / 100);
  const sw = Math.round((img.width * (x1 - x0)) / 100), sh = Math.round((img.height * (y1 - y0)) / 100);
  const c = createCanvas(sw, sh);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, sw, sh);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  if (gitter) {
    // Gitter for hver 10 % med etiketter, så agenten kan aflæse koordinater til et udsnit.
    g.strokeStyle = 'rgba(220,0,60,0.45)'; g.fillStyle = 'rgba(220,0,60,0.9)'; g.lineWidth = 1;
    g.font = `${Math.max(12, Math.round(sw / 90))}px sans-serif`;
    for (let k = 1; k < 10; k++) {
      const x = (sw * k) / 10, y = (sh * k) / 10;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, sh); g.moveTo(0, y); g.lineTo(sw, y); g.stroke();
      g.fillText(`${x0 + ((x1 - x0) * k) / 10}`, x + 3, 14 + 2);
      g.fillText(`${y0 + ((y1 - y0) * k) / 10}`, 3, y - 3);
    }
  }
  await doc.cleanup();
  return { png: new Uint8Array(c.toBuffer('image/png')), sider };
}
