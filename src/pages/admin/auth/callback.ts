// Google sends the browser back here. An allowed email goes on to the password.
import type { APIRoute } from 'astro';
import { ADMIN_EMAILS, adminConfigured, googleConfigured, clearCookie, googleEmail, readCookie, setCookie } from '../../../lib/admin-auth';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, url, redirect }) => {
  const started = await readCookie(cookies, 'google');
  clearCookie(cookies, 'google');
  if (!adminConfigured() || !googleConfigured() || !started) return redirect('/admin/login/?e=expired', 303);
  let email: string | null = null;
  try {
    email = await googleEmail(url, started);
  } catch (err) {
    console.error('Google sign-in failed', err);
  }
  if (!email) return redirect('/admin/login/?e=google', 303);
  if (!ADMIN_EMAILS.includes(email)) return redirect('/admin/login/?e=email', 303);
  await setCookie(cookies, 'password', { email, next: started.next });
  return redirect('/admin/login/', 303);
};
