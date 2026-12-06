// Who may open /admin. Two steps: sign in with Google using an allowed email,
// then the admin password. Server-only.
//
// Nothing is stored: each step gives the browser a signed, expiring cookie. The
// signing key includes the password, so changing the password signs everyone out.

import type { AstroCookies } from 'astro';
import { env } from 'cloudflare:workers';
import { ADMIN_PASSWORD, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from 'astro:env/server';
import { linkSecret } from './sheet';

// Google accounts that may sign in. Lower case.
export const ADMIN_EMAILS = ['kitbaaz@gmail.com'];

const MINUTE = 60;
const LIFETIME = { google: 10 * MINUTE, password: 10 * MINUTE, session: 7 * 24 * 60 * MINUTE }; // seconds
// google: on the way to Google and back. password: Google done, password not
// yet. session: signed in.
type Kind = keyof typeof LIFETIME;
type Claims = { email?: string; next?: string; state?: string; nonce?: string; verifier?: string };

export const googleConfigured = () => Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
// On the live site both steps are always needed. Local development may skip
// Google, so the admin page can be tried without a Google client.
export const skipGoogle = () => import.meta.env.DEV && !googleConfigured();
export const adminConfigured = () => Boolean(ADMIN_PASSWORD) && (googleConfigured() || skipGoogle());

/* ---------------- signed cookies ---------------- */

const encoder = new TextEncoder();
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const cookieKey = () => {
  if (!ADMIN_PASSWORD) throw new Error('ADMIN_PASSWORD is not set');
  return hmacKey(`kitbaaz-admin|${linkSecret()}|${ADMIN_PASSWORD}`);
};

const cookieName = (kind: Kind) => `${import.meta.env.DEV ? '' : '__Host-'}kb-admin-${kind}`;
const cookieOptions = { path: '/', httpOnly: true, secure: !import.meta.env.DEV, sameSite: 'lax' } as const;

export async function setCookie(cookies: AstroCookies, kind: Kind, claims: Claims): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + LIFETIME[kind];
  const body = b64url(encoder.encode(JSON.stringify({ ...claims, kind, exp })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await cookieKey(), encoder.encode(body)));
  cookies.set(cookieName(kind), `${body}.${b64url(sig)}`, { ...cookieOptions, maxAge: LIFETIME[kind] });
}

export async function readCookie(cookies: AstroCookies, kind: Kind): Promise<Claims | null> {
  const [body, sig, extra] = (cookies.get(cookieName(kind))?.value ?? '').split('.');
  if (!body || !sig || extra !== undefined || !ADMIN_PASSWORD) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await cookieKey(), fromB64url(sig), encoder.encode(body)))) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return claims.kind === kind && claims.exp > Date.now() / 1000 ? claims : null;
  } catch {
    return null;
  }
}

export const clearCookie = (cookies: AstroCookies, kind: Kind) => cookies.delete(cookieName(kind), cookieOptions);

// The signed-in admin, or null. Checks the list again, so removing an email
// from ADMIN_EMAILS signs that person out.
export async function currentAdmin(cookies: AstroCookies): Promise<{ email: string } | null> {
  if (!adminConfigured()) return null;
  const session = await readCookie(cookies, 'session');
  return session?.email && ADMIN_EMAILS.includes(session.email) ? { email: session.email } : null;
}

// Where to go after signing in: only pages inside /admin.
export const safeNext = (raw: string | null | undefined) =>
  raw && /^\/admin\/[\w\-/]*(\?[\w\-=&%]*)?$/.test(raw) ? raw : '/admin/';

/* ---------------- step 1: Google ---------------- */

const randomText = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const redirectUri = (url: URL) => `${url.origin}/admin/auth/callback`;

export async function googleSignInUrl(cookies: AstroCookies, url: URL, next: string): Promise<string> {
  const state = randomText();
  const nonce = randomText();
  const verifier = randomText();
  await setCookie(cookies, 'google', { state, nonce, verifier, next });
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(url),
    response_type: 'code',
    scope: 'openid email',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })}`;
}

// Google sent the browser back with a code. Returns the verified email, or null.
export async function googleEmail(url: URL, started: Claims): Promise<string | null> {
  const code = url.searchParams.get('code');
  if (!code || !started.state || url.searchParams.get('state') !== started.state) return null;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID!,
      client_secret: GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(url),
      grant_type: 'authorization_code',
      code_verifier: started.verifier ?? '',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google token endpoint: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const { id_token } = (await res.json()) as { id_token?: string };
  // Straight from Google over HTTPS, so the token's signature needs no extra
  // check (OpenID Connect Core 3.1.3.7); its contents do.
  const t = JSON.parse(new TextDecoder().decode(fromB64url(id_token?.split('.')[1] ?? '')));
  const valid =
    ['https://accounts.google.com', 'accounts.google.com'].includes(t.iss) &&
    t.aud === GOOGLE_CLIENT_ID &&
    t.exp > Date.now() / 1000 &&
    t.nonce === started.nonce &&
    t.email_verified === true;
  return valid ? String(t.email).toLowerCase() : null;
}

/* ---------------- step 2: password ---------------- */

const TRIES_KEY = 'admin-tries';
const MAX_TRIES = 5;
const LOCK_SECONDS = 15 * MINUTE;

// After MAX_TRIES wrong passwords, every password is refused for 15 minutes.
export async function checkPassword(typed: string): Promise<'ok' | 'wrong' | 'locked'> {
  const tries = (await env.SITE_CACHE.get<number>(TRIES_KEY, 'json')) ?? 0;
  if (tries >= MAX_TRIES) return 'locked';
  if (ADMIN_PASSWORD && (await sameText(typed, ADMIN_PASSWORD))) {
    if (tries) await env.SITE_CACHE.delete(TRIES_KEY);
    return 'ok';
  }
  await env.SITE_CACHE.put(TRIES_KEY, String(tries + 1), { expirationTtl: LOCK_SECONDS });
  return tries + 1 >= MAX_TRIES ? 'locked' : 'wrong';
}

// Takes the same time wherever the first difference is.
async function sameText(a: string, b: string): Promise<boolean> {
  const key = await hmacKey(randomText());
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(a));
  return crypto.subtle.verify('HMAC', key, sig, encoder.encode(b));
}
