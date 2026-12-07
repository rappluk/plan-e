import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

function displayManifestHtmlPlugin(): Plugin {
  return {
    name: 'plan-e-display-manifest-html',
    transformIndexHtml(html, ctx) {
      const reqUrl = ctx.originalUrl ?? ctx.path ?? '';
      const match = /^\/display\/([^/?#]+)/.exec(reqUrl);
      if (!match) return html;
      const displayId = decodeURIComponent(match[1]);
      return html.replace(
        'href="/manifest.webmanifest"',
        `href="/api/displays/${encodeURIComponent(displayId)}/manifest.webmanifest"`
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), displayManifestHtmlPlugin()],
  resolve: {
    alias: {
      '@plan-e/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['.ddev.site', 'localhost', '127.0.0.1', '.fritz.box'],
    watch: {
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 25,
      },
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:3000',
        ws: true,
      },
    },
  },
});
