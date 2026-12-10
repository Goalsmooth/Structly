import 'server-only';
import { createHmac } from 'node:crypto';

// ONLYOFFICE Document Server (egen server). Adressen og den fælles JWT-nøgle sættes som miljøvariabler.
export const ONLYOFFICE_URL = (process.env.ONLYOFFICE_URL ?? '').replace(/\/$/, '');
const SECRET = process.env.ONLYOFFICE_JWT_SECRET ?? '';

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

/** HS256-JWT, som Document Server kræver for at åbne konfigurationen. */
export function signer(payload: object): string {
  const data = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}`;
  return `${data}.${createHmac('sha256', SECRET).update(data).digest('base64url')}`;
}
