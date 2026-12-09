import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Editorens filer (ca. 24 MB) og skabelonerne caches i browseren, så de ikke hentes igen ved hvert dokument.
  async headers() {
    return [
      { source: '/vendor/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }] },
      { source: '/templates/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
    ];
  },
};

export default nextConfig;
