// 1. Refuses form POSTs sent from other websites (CSRF), like Astro's built-in
// security.checkOrigin, which is switched off in astro.config.mjs because the
// payment gateway sends customers back with a form POST from its own site.
//
// The /api/pay/ callbacks are the only exception. They are safe without the
// check: they trust nothing in the request and ask SSLCommerz to confirm each
// payment (src/lib/sslcommerz.ts).
//
// 2. Lets only signed-in admins open /admin (src/lib/admin-auth.ts).

import { defineMiddleware } from 'astro:middleware';
import { currentAdmin } from './lib/admin-auth';

const GATEWAY_CALLBACKS = ['/api/pay/success', '/api/pay/fail', '/api/pay/cancel', '/api/pay/ipn'];
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];
// The only admin routes that open without being signed in.
const SIGN_IN_ROUTES = ['/admin/login', '/admin/auth/google', '/admin/auth/callback', '/admin/auth/password'];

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

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, isPrerendered } = context;
  if (isPrerendered) return next();
  const path = url.pathname.replace(/\/+$/, '');
  if (!GATEWAY_CALLBACKS.includes(path) && isCrossSiteForm(request, url)) {
    return new Response(`Cross-site ${request.method} form submissions are forbidden`, { status: 403 });
  }

  // The matched route, not the typed address, so odd spellings of the address
  // cannot get around the check.
  const route = context.routePattern.replace(/\/+$/, '');
  if (route !== '/admin' && !route.startsWith('/admin/')) return next();

  const reads = request.method === 'GET' || request.method === 'HEAD';
  if (!reads && request.headers.get('origin') !== url.origin) return new Response('Forbidden', { status: 403 });

  if (!SIGN_IN_ROUTES.includes(route)) {
    const admin = await currentAdmin(context.cookies);
    if (!admin) {
      const back = reads ? `?next=${encodeURIComponent(url.pathname + url.search)}` : '';
      return privatePage(context.redirect(`/admin/login/${back}`, 303));
    }
    context.locals.admin = admin;
  }
  return privatePage(await next());
});

// Admin pages: never stored, never in Google, never inside another site's frame.
function privatePage(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'private, no-store');
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('x-frame-options', 'DENY');
  out.headers.set('content-security-policy', "frame-ancestors 'none'");
  out.headers.set('referrer-policy', 'same-origin');
  return out;
}
