/** Deployed origin without a trailing slash (VITE_SITE_URL in .env; the fallback is the live GitHub Pages URL). */
export const SITE_URL =
  (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '') || 'https://wenguoxing.github.io/stacklab';

/** Support / sales contact. Also hard-coded in public/privacy and public/terms (static HTML cannot import it). */
export const SUPPORT_EMAIL = 'wenguoxing@hotmail.com';

/** Resolves a public-asset path ('privacy/', 'og.png', '/terms/') against Vite's base. */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}
