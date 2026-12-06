import type { APIRoute } from 'astro';
import { clearCookie } from '../../../lib/admin-auth';

export const prerender = false;

export const POST: APIRoute = ({ cookies, redirect }) => {
  clearCookie(cookies, 'session');
  return redirect('/admin/login/?e=out', 303);
};
