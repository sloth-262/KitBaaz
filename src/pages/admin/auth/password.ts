// Step 2 of signing in: the admin password, only after Google.
import type { APIRoute } from 'astro';
import { ADMIN_EMAILS, adminConfigured, checkPassword, clearCookie, readCookie, safeNext, setCookie, skipGoogle } from '../../../lib/admin-auth';

export const prerender = false;

export const POST: APIRoute = async ({ cookies, request, redirect }) => {
  if (!adminConfigured()) return redirect('/admin/login/', 303);
  const form = await request.formData();
  const step = skipGoogle()
    ? { email: ADMIN_EMAILS[0], next: String(form.get('next') ?? '') }
    : await readCookie(cookies, 'password');
  if (!step?.email || !ADMIN_EMAILS.includes(step.email)) return redirect('/admin/login/?e=expired', 303);

  const result = await checkPassword(String(form.get('password') ?? ''));
  if (result !== 'ok') return redirect(`/admin/login/?e=${result}`, 303);

  clearCookie(cookies, 'password');
  await setCookie(cookies, 'session', { email: step.email });
  return redirect(safeNext(step.next), 303);
};
