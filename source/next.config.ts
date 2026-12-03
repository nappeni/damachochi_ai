import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  output: process.env.STATIC_EXPORT === '1' ? 'export' : undefined,
};
export default config;
