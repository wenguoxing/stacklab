/** Deployed origin without a trailing slash. Falls back to the GitHub Pages layout of this repo. */
export const SITE_URL =
  (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '') || 'https://YOUR-USERNAME.github.io/stacklab';

/** Resolves a public-asset path ('privacy/', 'og.png', '/terms/') against Vite's base. */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}
