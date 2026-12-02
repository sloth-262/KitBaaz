// Bangla QR (Bangladesh Bank's interoperable QR, built on the EMVCo
// merchant-presented QR standard). Shakil's bank or MFS gives him a static
// Bangla QR; its text is kept in the Sheet's Settings tab ("Bangla QR text").
// For each order we turn it into a one-off QR with the advance amount and the
// order number filled in, so the customer's app shows the right amount.
//
// The payload is a list of fields: 2-digit ID, 2-digit length, value.
// Field 63 is a CRC-16/CCITT-FALSE checksum over everything before its value.
// Shared by the browser (thank-you page) and the server.

type Field = { id: string; value: string };

// CRC-16/CCITT-FALSE: polynomial 0x1021, start 0xFFFF. Returns 4 uppercase hex digits.
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseFields(text: string): Field[] | null {
  const out: Field[] = [];
  let i = 0;
  while (i < text.length) {
    const id = text.slice(i, i + 2);
    const len = Number(text.slice(i + 2, i + 4));
    if (!/^\d\d$/.test(id) || !/^\d\d$/.test(text.slice(i + 2, i + 4))) return null;
    const value = text.slice(i + 4, i + 4 + len);
    if (value.length !== len) return null;
    out.push({ id, value });
    i += 4 + len;
  }
  return out;
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

export type BanglaQr = { fields: Field[]; merchantName: string | null; city: string | null };

export type QrProblem = 'empty' | 'not_emv' | 'bad_checksum' | 'not_bangladesh';

// Reads and checks a QR's text. Spaces and line breaks from copy-paste are removed.
export function parseBanglaQr(raw: string | null | undefined): { qr: BanglaQr | null; problem: QrProblem | null } {
  const text = String(raw ?? '').replace(/[\r\n\t]/g, '').trim();
  if (!text) return { qr: null, problem: 'empty' };
  const fields = parseFields(text);
  if (!fields || fields[0]?.id !== '00' || fields[0].value !== '01') return { qr: null, problem: 'not_emv' };
  const last = fields[fields.length - 1];
  if (last.id !== '63' || last.value.length !== 4) return { qr: null, problem: 'not_emv' };
  if (crc16(text.slice(0, -4)) !== last.value.toUpperCase()) return { qr: null, problem: 'bad_checksum' };
  const get = (id: string) => fields.find((f) => f.id === id)?.value ?? null;
  // 58 = country, 53 = currency (050 = Taka).
  if (get('58') !== 'BD' || (get('53') !== null && get('53') !== '050')) return { qr: null, problem: 'not_bangladesh' };
  return { qr: { fields: fields.slice(0, -1), merchantName: get('59'), city: get('60') }, problem: null };
}

// Builds the QR text for one payment: dynamic (01 = 12), amount (54) and
// the order number as bill number and reference (62/01 and 62/05).
export function qrForPayment(qr: BanglaQr, amountTk: number, orderId: string): string {
  const byId = new Map(qr.fields.map((f) => [f.id, f.value]));
  byId.set('01', '12');
  byId.set('54', String(Math.round(amountTk)));

  const extra = new Map((parseFields(byId.get('62') ?? '') ?? []).map((f) => [f.id, f.value]));
  const ref = orderId.slice(0, 25);
  extra.set('01', ref);
  extra.set('05', ref);
  byId.set('62', [...extra].sort(([a], [b]) => a.localeCompare(b)).map(([id, v]) => field(id, v)).join(''));

  const body = [...byId]
    .sort(([a], [b]) => a.localeCompare(b)) // 00 first, 63 (added below) last
    .map(([id, v]) => field(id, v))
    .join('');
  const withCrcHeader = `${body}6304`;
  return withCrcHeader + crc16(withCrcHeader);
}
