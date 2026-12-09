// Kopierer SuperDocs browser-build og DOCX-motoren til public/vendor, så de serveres fra vores eget domæne.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const pkgDir = (name) => join(process.cwd(), 'node_modules', name);
const out = join(process.cwd(), 'public', 'vendor');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'engine'), { recursive: true });
cpSync(join(pkgDir('superdoc'), 'dist-cdn'), join(out, 'superdoc'), { recursive: true });
cpSync(join(pkgDir('@superdoc/docx-engine'), 'dist-cdn'), join(out, 'engine', 'dist-cdn'), { recursive: true });
console.log('SuperDoc kopieret til public/vendor');
