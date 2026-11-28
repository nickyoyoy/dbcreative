import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const nocoUrl =
    env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
  const nocoToken = env.NOCODB_TOKEN || '';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      host: true,
      watch: {
        ignored: ['**/data/raw/**'],
      },
      proxy: {
        '/api/tiktok-oembed': {
          target: 'https://www.tiktok.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/tiktok-oembed/, '/oembed'),
        },
        '/api/nocodb': {
          target: nocoUrl,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/nocodb/, ''),
          headers: nocoToken ? { 'xc-token': nocoToken } : {},
        },
      },
    },
  };
});
