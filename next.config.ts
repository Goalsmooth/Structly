import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PDF-læseren (pdf.js) indlæses af Node direkte i stedet for at blive bundtet.
  serverExternalPackages: ['unpdf', '@napi-rs/canvas'],
  // Editorsiden og A0-eksporten læser skabelonerne direkte fra disken, når et dokument åbnes første gang.
  outputFileTracingIncludes: { '/sager/**': ['./public/templates/*.docx', './public/templates/*.xlsx'] },
  // Skabelonerne caches i browseren, så de ikke hentes igen ved hvert dokument.
  async headers() {
    return [
      { source: '/templates/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
    ];
  },
};

export default nextConfig;
