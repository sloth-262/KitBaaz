// Kit photos, kept in Cloudflare KV (KIT_PHOTOS) and served by
// src/pages/photos/[file].ts. Server-only.
//
// The admin page shrinks every photo in the browser before sending it
// (src/components/KitForm.astro): always two JPEGs, 1200 x 800 and 720 x 480.
// That also removes what phones hide in photos, such as the place they were taken.
//
// A photo's id is a fingerprint of its content, so a file never changes and
// browsers may keep it for good. A new photo gets a new id.

import { env } from 'cloudflare:workers';
import { photoInUse } from './kits';

export const PHOTO_FILE = /^[0-9a-f]{32}(-s)?\.jpg$/;
const files = (id: string) => [`${id}.jpg`, `${id}-s.jpg`];

const MAX_BYTES = 1_500_000;

// A kit's photos: the main one and this many more.
export const MORE_PHOTOS = 7;

export type PhotoUpload = { large: ArrayBuffer; small: ArrayBuffer };

// The main photo in a submitted form: null = none chosen, 'bad' = not what the admin page sends.
export const photoFromForm = (form: FormData) => readUpload(form.get('photo'), form.get('photoSmall'));

// The photos added to the ones after it. 'many' = more than a kit can have.
export async function morePhotosFromForm(form: FormData): Promise<PhotoUpload[] | 'bad' | 'many'> {
  const [large, small] = [form.getAll('more'), form.getAll('moreSmall')];
  if (large.length !== small.length) return 'bad';
  if (large.length > MORE_PHOTOS) return 'many';
  const uploads: PhotoUpload[] = [];
  for (const [i, file] of large.entries()) {
    const upload = await readUpload(file, small[i]);
    if (upload === 'bad') return 'bad';
    if (upload) uploads.push(upload); // an input with nothing chosen sends one empty file
  }
  return uploads;
}

async function readUpload(...files: (FormDataEntryValue | null)[]): Promise<PhotoUpload | 'bad' | null> {
  const [large, small] = files.map((f) => (f instanceof File && f.size > 0 ? f : null));
  if (!large && !small) return null;
  if (!large || !small || large.size > MAX_BYTES || small.size > MAX_BYTES) return 'bad';
  const photo = { large: await large.arrayBuffer(), small: await small.arrayBuffer() };
  return isJpeg(photo.large) && isJpeg(photo.small) ? photo : 'bad';
}

function isJpeg(bytes: ArrayBuffer): boolean {
  const b = new Uint8Array(bytes);
  return b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

export async function storePhoto(photo: PhotoUpload): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', photo.large));
  const id = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const [large, small] = files(id);
  await Promise.all([env.KIT_PHOTOS.put(large, photo.large), env.KIT_PHOTOS.put(small, photo.small)]);
  return id;
}

// Removes a photo no kit uses any more. It stays for 10 more minutes, for pages
// that were opened or cached just before.
export async function retirePhoto(id: string): Promise<void> {
  if (await photoInUse(id)) return;
  for (const file of files(id)) {
    const bytes = await env.KIT_PHOTOS.get(file, 'arrayBuffer');
    if (bytes) await env.KIT_PHOTOS.put(file, bytes, { expirationTtl: 600 });
  }
}
