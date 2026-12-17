import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    env: { NEXT_PUBLIC_API_URL: 'http://api.test', NEXT_PUBLIC_SITE_URL: 'http://site.test', NEXT_PUBLIC_MEDIA_URL: 'http://media.test' },
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
