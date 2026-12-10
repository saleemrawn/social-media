import { config } from '../config.js';

/** A link to an SPA page carrying a one-time token: `${APP_URL}${pagePath}?token=…`. */
export function appLink(pagePath: string, token: string): string {
  const url = new URL(pagePath, config.appUrl);
  url.searchParams.set('token', token);
  return url.toString();
}
