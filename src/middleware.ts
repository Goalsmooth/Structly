import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Den offentlige side (forside, eksempler, pris og kontakt) og tjek af underskrifter (/verificer) kan ses uden login.
const OFFENTLIG = ['/', '/eksempler', '/pris'];

// Fornyer login-sessionen og sender ikke-loggede brugere til /login.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // getClaims tjekker login-tokenet lokalt (JWKS i cache) i stedet for et kald til Supabase pr. side.
  const { data } = await supabase.auth.getClaims();
  const sti = request.nextUrl.pathname;
  // Loggede brugere går direkte til deres sager, som før.
  if (data?.claims && sti === '/') return NextResponse.redirect(new URL('/sager', request.url));
  if (!data?.claims && !sti.startsWith('/login') && !sti.startsWith('/verificer') && !OFFENTLIG.includes(sti)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return response;
}

export const config = { matcher: ['/((?!_next|templates|video|api/mcp|api/onlyoffice/callback|api/viden/br18|favicon.ico).*)'] };
