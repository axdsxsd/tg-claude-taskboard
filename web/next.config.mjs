/** @type {import('next').NextConfig} */
const nextConfig = {
  // React Strict Mode double-invokes effects in dev → duplicate /api/generate-tz
  // (and other effect) calls. Turn it off so Claude isn't hit twice.
  reactStrictMode: false,
  experimental: {},
};

export default nextConfig;
