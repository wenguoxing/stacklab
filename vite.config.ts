import { defineConfig, type Plugin } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Emits robots.txt and sitemap.xml at build time so they always carry the
 * deployed origin (VITE_SITE_URL from .env) instead of a hard-coded host.
 * VITE_SITE_URL must NOT be passed through CI variables — an empty repo
 * variable would override the committed .env and produce "https:///".
 */
function siteFilesPlugin(): Plugin {
  let site = '';
  return {
    name: 'stacklab:site-files',
    apply: 'build',
    config(cfg, cfgEnv) {
      site = (loadEnv(cfgEnv.mode, cfg.envDir ?? cfg.root ?? '.', 'VITE_').VITE_SITE_URL ?? '')
        .trim()
        .replace(/\/+$/, '');
    },
    generateBundle() {
      const urls = ['', 'privacy/', 'terms/', 'refund-policy/'].map((p) => `${site}/${p}`);
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source:
          '<?xml version="1.0" encoding="UTF-8"?>\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n') +
          '\n</urlset>\n',
      });
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`,
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  // Relative base so the same build works under https://<user>.github.io/<repo>/.
  base: command === 'build' ? './' : '/',
  plugins: [react(), siteFilesPlugin()],
  // workers/api tests use node:sqlite as a D1 stand-in, so they need the node environment too.
  test: { environment: 'node', include: ['src/**/*.test.ts', 'workers/api/**/*.test.ts'] },
  // No source maps in the deployed artifact: the repo is public (nothing to hide),
  // nothing consumes .map files, and they would only inflate the Pages upload.
  build: { target: 'es2022', sourcemap: false },
}));
