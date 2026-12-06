// Serves the kit photos uploaded on the admin page (src/lib/photos.ts).
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { PHOTO_FILE } from '../../lib/photos';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const file = params.file ?? '';
  const photo = PHOTO_FILE.test(file) ? await env.KIT_PHOTOS.get(file, { type: 'stream', cacheTtl: 600 }) : null;
  if (!photo) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(photo, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable', // a file never changes: see photos.ts
      'x-content-type-options': 'nosniff',
    },
  });
};
