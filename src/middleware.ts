// Refuses form POSTs sent from other websites (CSRF), like Astro's built-in
// security.checkOrigin, which is switched off in astro.config.mjs because the
// payment gateway sends customers back with a form POST from its own site.
//
// The /api/pay/ callbacks are the only exception. They are safe without the
// check: they trust nothing in the request and ask SSLCommerz to confirm each
// payment (src/lib/sslcommerz.ts).

import { defineMiddleware } from 'astro:middleware';

const GATEWAY_CALLBACKS = ['/api/pay/success', '/api/pay/fail', '/api/pay/cancel', '/api/pay/ipn'];
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

export function isCrossSiteForm(request: Request, url: URL): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return false;
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  if (type && !FORM_TYPES.some((t) => type.includes(t))) return false;
  const site = request.headers.get('sec-fetch-site');
  if (site === 'same-origin' || site === 'none') return false;
  if (site) return true;
  const origin = request.headers.get('origin');
  return Boolean(origin) && origin !== url.origin;
}

export const onRequest = defineMiddleware((context, next) => {
  const { request, url, isPrerendered } = context;
  if (isPrerendered) return next();
  const path = url.pathname.replace(/\/+$/, '');
  if (!GATEWAY_CALLBACKS.includes(path) && isCrossSiteForm(request, url)) {
    return new Response(`Cross-site ${request.method} form submissions are forbidden`, { status: 403 });
  }
  return next();
});
