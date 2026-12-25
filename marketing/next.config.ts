import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Plain files in `out/`, for a host without a Node server. The headers are in public/_headers, the forms in functions/.
  output: 'export',
  // English and Bangla have their own <html lang>, so the 404 page needs its own document too.
  experimental: { globalNotFound: true },
  images: { unoptimized: true }, // nothing can resize pictures on request: keep those in src/images small
};

export default nextConfig;
