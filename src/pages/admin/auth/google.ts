// Step 1 of signing in: sends the browser to Google.
import type { APIRoute } from 'astro';
import { adminConfigured, googleConfigured, googleSignInUrl, safeNext } from '../../../lib/admin-auth';

export const prerender = false;

export const POST: APIRoute = async ({ cookies, url, request, redirect }) => {
  if (!adminConfigured() || !googleConfigured()) return redirect('/admin/login/', 303);
  const form = await request.formData();
  return redirect(await googleSignInUrl(cookies, url, safeNext(String(form.get('next') ?? ''))), 303);
};
