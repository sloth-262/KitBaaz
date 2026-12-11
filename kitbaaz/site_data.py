# What the public site shows: the kits (database, kitbaaz/kits.py), and their
# prices, the payment details and the shop settings (Google Sheet). Server-only.
#
# The Sheet is slow (1–3 s) and has daily limits, so the last copy of all this is
# kept in memory and in the database (kv table). A copy older than FRESH_S is
# still served at once while a fresh one is fetched in the background, so a price
# changed in the Sheet shows on the site within a few minutes. Changes made on
# the admin page are fetched at once (refresh_site_data).

import json
import logging
import re
import threading
import time

from . import store
from .bangla_qr import parse_bangla_qr
from .kits import read_kits
from .order import PAYMENT_METHODS, normalize_phone
from .sheet import post_to_sheet, sheet_configured
from .site import SITE
from .sslcommerz import sslcommerz_configured

log = logging.getLogger(__name__)

KEY = 'site-data-v2'
FRESH_S = 3 * 60
RETRY_S = 60  # after a read that could not get everything
READ_S = 30  # longer than a read takes

# at: when the read started. complete: False = the Sheet or the database could
# not be read, so that part is from an older copy, or missing.
_memory: dict | None = None
_last_read = 0.0  # when this server last started a read
_lock = threading.Lock()


def _empty() -> dict:
    return {'kits': [], 'prices': {}, 'payments': None, 'shop': SITE['defaults']}


def _fresh(entry: dict) -> bool:
    return time.time() - entry['at'] < (FRESH_S if entry['complete'] else RETRY_S)


def get_site_data() -> dict:
    global _memory, _last_read
    memory = _memory
    if memory and _fresh(memory):
        return memory['data']

    stored = _read_store()
    with _lock:
        if stored and (not _memory or stored['at'] > _memory['at']):
            _memory = stored
        memory = _memory
    # Nothing stored yet (first visit after a start): wait for the Sheet once.
    if not memory:
        return _refresh()['data']
    # One visitor at a time fetches the new copy.
    with _lock:
        start = not _fresh(memory) and time.time() - _last_read > READ_S
        if start:
            _last_read = time.time()
    if start:
        _in_background(_refresh)
    return memory['data']


def get_kits() -> list[dict]:
    """The kits customers see. The admin page reads the database itself."""
    return [k for k in get_site_data()['kits'] if k['active']]


def get_prices() -> dict:
    return get_site_data()['prices']


def get_shop() -> dict:
    """Contact details and pre-order terms, for every page that shows them."""
    return get_site_data()['shop']


def refresh_site_data() -> None:
    """Call after a change on the admin page, so the site shows it soon."""
    _in_background(_refresh)


def kit_list(kits: list[dict]) -> list[dict]:
    """Sent to the Sheet so it can add a Prices row for any kit it does not list yet."""
    return [{'code': k['code'], 'name': k['name']} for k in kits]


def available_payments() -> list[str]:
    """The ways to pay the advance that the site offers right now. Shakil turns
    them on and off in the Sheet's Settings tab:
    - online: while SSLCommerz is set up
    - bkash, nagad, rocket: while that wallet's number is filled in
    - qr: while the "Bangla QR text" is a valid Bangla QR (and SITE['banglaQr'] is on)
    - bank: while "Bank account number" is filled in
    Without the Sheet's details (not reachable, no copy yet, local development),
    or with none filled in, the wallets and bank are offered as before and the
    thank-you page says "we will call you with the number", so orders never stop."""
    payments = get_site_data()['payments']

    def filled(v) -> bool:
        return isinstance(v, str) and v.strip() != ''

    def offered(m: str) -> bool:
        if m == 'online':
            return sslcommerz_configured()
        if m == 'qr':
            return SITE['banglaQr'] and parse_bangla_qr(((payments or {}).get('qr') or {}).get('payload'))[0] is not None
        if not payments:
            return True
        if m == 'bank':
            return filled((payments.get('bank') or {}).get('accountNumber'))
        return filled((payments.get(m) or {}).get('number'))

    methods = [m for m in PAYMENT_METHODS if offered(m)]
    return methods or [m for m in PAYMENT_METHODS if m not in ('online', 'qr')]


def _in_background(fn) -> None:
    def run():
        try:
            fn()
        except Exception:  # noqa: BLE001
            log.exception('Background site data refresh failed')

    threading.Thread(target=run, daemon=True).start()


def _refresh() -> dict:
    """Reads everything again. Never fails: what cannot be read is kept from the last copy."""
    global _memory, _last_read
    at = time.time()
    with _lock:
        _last_read = at
    complete = True

    try:
        kits = read_kits()
    except Exception:  # noqa: BLE001
        log.exception('Could not read the kits. In local development, run "flask --app kitbaaz migrate" once')
        complete, kits = False, None

    sheet = None
    if sheet_configured():  # not in local development without a Sheet
        try:
            sheet = _read_sheet(kits if kits is not None else (_memory['data']['kits'] if _memory else []))
        except Exception:  # noqa: BLE001
            log.exception('Could not read prices and settings from the Sheet')
            complete = False

    with _lock:
        # A read that started later may have finished first: that one is newer.
        if _memory and _memory['at'] > at:
            return _memory
        data = {**(_memory['data'] if _memory else _empty()), **(sheet or {})}
        if kits is not None:
            data['kits'] = kits
        _memory = {'at': at, 'complete': complete, 'data': data}
        entry = _memory
    if complete:
        try:
            store.put(KEY, json.dumps(entry, ensure_ascii=False))
        except Exception:  # noqa: BLE001
            log.exception('Saving the site data copy failed')
    return entry


def _read_sheet(kits: list[dict]) -> dict:
    reply = post_to_sheet(
        {
            'action': 'siteData',
            'kits': kit_list(kits),
            # Fills in the Settings rows the Sheet does not have yet (SITE_SETTINGS in Code.gs).
            'settings': {
                'WhatsApp number': normalize_phone(SITE['defaults']['whatsapp'] or '') or '',
                'Phone number': SITE['defaults']['phone'] or '',
                'Messenger username': SITE['defaults']['messengerUsername'] or '',
                'Contact email': SITE['defaults']['email'] or '',
                'Pre-orders open': 'Yes' if SITE['defaults']['preorderOpen'] else 'No',
            },
        }
    )
    if not reply.get('ok'):
        raise RuntimeError(f"Sheet rejected siteData: {reply.get('error')}")
    return {
        'payments': _parse_payments(reply.get('payments')),
        'prices': _parse_prices(reply.get('prices')),
        'shop': _parse_shop(reply.get('settings')),
    }


def _read_store() -> dict | None:
    try:
        e = store.get_json(KEY)
        if not isinstance(e, dict) or not isinstance(e.get('at'), (int, float)) or not e.get('data'):
            return None
        for k in e['data'].get('kits', []):
            k.setdefault('morePhotos', [])
        return e
    except Exception:  # noqa: BLE001
        log.exception('Reading the site data copy failed')
        return None


def _parse_prices(raw) -> dict:
    out = {}
    if isinstance(raw, dict):
        for code, v in raw.items():
            if isinstance(v, int) and not isinstance(v, bool) and v > 0:
                out[code.upper()] = v
            elif isinstance(v, float) and v.is_integer() and v > 0:
                out[code.upper()] = int(v)
    return out


def _parse_shop(raw) -> dict:
    """Anything the Sheet has wrong falls back to the default (numbers) or is left
    out (contacts), so a typing mistake cannot break a page or an order. A contact
    the Sheet has no row for yet keeps the default."""
    d = SITE['defaults']
    if not isinstance(raw, dict):
        return d  # the Sheet's script is older than the website
    s = raw
    missing = object()

    def text(key, pattern, default):
        v = s.get(key, missing)
        if v is missing:
            return default
        return v if isinstance(v, str) and re.fullmatch(pattern, v) else None

    def whole(v, lo, hi):
        if isinstance(v, bool):
            v = int(v)
        try:
            n = float(v) if not isinstance(v, str) or v.strip() else float('nan')
        except (TypeError, ValueError):
            return None
        return int(n) if n == n and n.is_integer() and lo <= n <= hi else None

    mobile = normalize_phone(s['whatsapp']) if isinstance(s.get('whatsapp'), str) else None
    lo, hi = whole(s.get('daysMin'), 1, 120), whole(s.get('daysMax'), 1, 120)
    advance = whole(s.get('advancePercent'), 10, 90)
    return {
        'whatsapp': d['whatsapp'] if 'whatsapp' not in s else (f'88{mobile}' if mobile else None),
        'phone': text('phone', r'0[0-9]{7,11}', d['phone']),
        'messengerUsername': text('messenger', r'[A-Za-z0-9.]{3,50}', d['messengerUsername']),
        'facebookUrl': text('facebook', r'(?i)https://([a-z]+\.)?(facebook|fb)\.com/\S+', d['facebookUrl']),
        'email': text('email', r'[^\s@]+@[^\s@]+\.[A-Za-z]{2,}', d['email']),
        'preorderOpen': s['preorderOpen'] if isinstance(s.get('preorderOpen'), bool) else d['preorderOpen'],
        'advancePercent': advance if advance is not None else d['advancePercent'],
        'deliveryDays': {'min': lo, 'max': hi} if lo is not None and hi is not None and lo <= hi else d['deliveryDays'],
    }


def _parse_payments(raw):
    return raw if isinstance(raw, dict) and 'bank' in raw else None


def reset_for_tests() -> None:
    global _memory, _last_read
    with _lock:
        _memory, _last_read = None, 0.0
