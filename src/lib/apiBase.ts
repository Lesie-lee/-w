/**
 * API base for the deployed CloudBase backend.
 *
 * Local dev keeps the Vite proxy (relative paths). Production builds inject
 * VITE_API_BASE at build time so browser requests go to the HTTP access
 * service of the cloud function instead of the static hosting domain.
 */
export const API_BASE: string = import.meta.env.VITE_API_BASE || ''

export function apiUrl(path: string): string {
  // Production: VITE_API_BASE already includes the gateway /api route,
  // so callers pass unprefixed paths such as /chat.
  if (API_BASE) return `${API_BASE}${path}`
  // Local dev: Vite proxies /api and /health to the local backend.
  // Restore /api for business endpoints; /health is served directly.
  return path === '/health' ? path : `/api${path}`
}
