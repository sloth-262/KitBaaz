// The kit catalogue in the database (D1, table in migrations/). Server-only.
// Public pages do not read it directly: they use the cached copy in
// src/lib/site-data.ts (getKits).

import { env } from 'cloudflare:workers';
import { SERIES, type Kind, type Product, type Series } from '../data/products';

// version goes up with every change. The admin page sends back the one it was
// showing, so an old page cannot overwrite a newer change.
export type StoredKit = Product & { version: number };
export type KitInput = Omit<Product, 'slug'>;

type Row = {
  code: string;
  series: string;
  kind: string;
  age_min: number | null;
  name: string;
  name_bn: string;
  summary_bn: string;
  requires_bn: string;
  learn_bn: string;
  specs_bn: string;
  box_bn: string;
  photo: string | null;
  more_photos: string;
  visible: number;
  sort: number;
  version: number;
};

// The lists are stored as text, one item per line.
export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const fromRow = (r: Row): StoredKit => ({
  code: r.code,
  slug: r.code.toLowerCase(),
  name: r.name,
  nameBn: r.name_bn,
  series: r.series as Series,
  kind: r.kind as Kind,
  requiresBn: r.requires_bn || null,
  summaryBn: r.summary_bn,
  ageMin: r.age_min,
  photo: r.photo,
  morePhotos: toLines(r.more_photos),
  inTheBoxBn: toLines(r.box_bn),
  learnBn: toLines(r.learn_bn),
  specsBn: toLines(r.specs_bn),
  active: r.visible === 1,
  version: r.version,
});

// Everything but the code, which never changes, and the order.
const toRow = (k: KitInput) => ({
  series: k.series,
  kind: k.kind,
  age_min: k.ageMin,
  name: k.name,
  name_bn: k.nameBn,
  summary_bn: k.summaryBn,
  requires_bn: k.requiresBn ?? '',
  learn_bn: k.learnBn.join('\n'),
  specs_bn: k.specsBn.join('\n'),
  box_bn: k.inTheBoxBn.join('\n'),
  photo: k.photo,
  more_photos: k.morePhotos.join('\n'),
  visible: k.active ? 1 : 0,
});

// Every kit, hidden ones too, in the order the site shows them.
export async function readKits(): Promise<StoredKit[]> {
  const { results } = await env.DB.prepare('SELECT * FROM kits ORDER BY sort, code').all<Row>();
  const place = (k: Product) => SERIES.findIndex((s) => s.id === k.series);
  return results.map(fromRow).sort((a, b) => place(a) - place(b)); // keeps the order within a series
}

export async function readKit(code: string): Promise<StoredKit | null> {
  const row = await env.DB.prepare('SELECT * FROM kits WHERE code = ?').bind(code.toUpperCase()).first<Row>();
  return row ? fromRow(row) : null;
}

// Adds the kit at the end of its series. False if the code is already used.
export async function insertKit(k: KitInput): Promise<boolean> {
  const row = { code: k.code, ...toRow(k) };
  const columns = Object.keys(row);
  const sql = `INSERT INTO kits (${columns.join(', ')}, sort)
    SELECT ${columns.map(() => '?').join(', ')}, COALESCE(MAX(sort), 0) + 1 FROM kits WHERE true
    ON CONFLICT (code) DO NOTHING`;
  const { meta } = await env.DB.prepare(sql).bind(...Object.values(row)).run();
  return meta.changes > 0;
}

// False if the kit changed since `version`, or is gone.
export async function updateKit(k: KitInput, version: number): Promise<boolean> {
  const row = toRow(k);
  const set = Object.keys(row).map((column) => `${column} = ?`);
  const sql = `UPDATE kits SET ${set.join(', ')}, version = version + 1 WHERE code = ? AND version = ?`;
  const { meta } = await env.DB.prepare(sql).bind(...Object.values(row), k.code, version).run();
  return meta.changes > 0;
}

// Only a hidden kit can be deleted. False if it is shown, changed or gone.
export async function deleteKit(code: string, version: number): Promise<boolean> {
  const { meta } = await env.DB.prepare('DELETE FROM kits WHERE code = ? AND version = ? AND visible = 0').bind(code, version).run();
  return meta.changes > 0;
}

export async function photoInUse(photo: string): Promise<boolean> {
  return (await env.DB.prepare('SELECT code FROM kits WHERE photo = ?1 OR instr(more_photos, ?1) > 0 LIMIT 1').bind(photo).first()) !== null;
}
