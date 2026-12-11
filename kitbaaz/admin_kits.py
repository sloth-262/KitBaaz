# Adding, changing and deleting kits on the admin page. Server-only.

import logging
import re

from .bn import to_bn_digits, to_en_digits
from .catalog import KINDS, SERIES
from .kits import delete_kit, insert_kit, to_lines, update_kit
from .photos import MORE_PHOTOS, more_photos_from_form, photo_from_form, retire_photo, store_photo
from .site_data import refresh_site_data

log = logging.getLogger(__name__)

CHANGED = 'এই পাতা খোলার পর কিটটি বদলে গেছে, তাই কিছুই সেভ হয়নি। নতুন তথ্য দেখে আবার করুন।'

# How much text fits on the site. The form shows the same limits.
LIMITS = {'name': 160, 'nameBn': 120, 'summaryBn': 400, 'requiresBn': 300, 'line': 200, 'lines': 40}


def _failed(message: str, errors: dict | None = None) -> dict:
    return {'ok': False, 'message': message, 'errors': errors or {}}


def typed_code(form) -> str:
    """A new kit's code, as typed on the form."""
    return to_en_digits(form.get('code', '')).strip().upper()


def _kit_from_form(form, code: str) -> tuple[dict, dict]:
    """Reads the form (templates/admin/kit_form.html), all but the photos."""
    errors: dict[str, str] = {}

    def raw(key: str) -> str:
        return re.sub(r'\r\n?', '\n', form.get(key, ''))

    def text(key: str, min_len: int, message: str) -> str:
        v = re.sub(r'\s+', ' ', raw(key)).strip()
        if len(v) < min_len or len(v) > LIMITS[key]:
            errors[key] = message
        return v

    # Names are also written in the Google Sheet, which runs text like "=..." as a formula.
    def name(key: str, message: str) -> str:
        v = text(key, 2, message)
        if re.match(r"[=+\-@']", v):
            errors[key] = 'নামের শুরুতে অক্ষর বা সংখ্যা দিন, চিহ্ন নয়।'
        return v

    def lines(key: str) -> list[str]:
        items = [re.sub(r'\s+', ' ', line) for line in to_lines(raw(key))]
        if len(items) > LIMITS['lines'] or any(len(i) > LIMITS['line'] for i in items):
            errors[key] = 'প্রতি লাইনে একটি করে লিখুন। সর্বোচ্চ ৪০ লাইন, প্রতি লাইন ২০০ অক্ষরের মধ্যে।'
        return items

    # The Sheet accepts the same codes (readPrices_ in Code.gs).
    if not re.fullmatch(r'[A-Z0-9][A-Z0-9-]{1,10}[A-Z0-9]', code):
        errors['code'] = 'ACEBOTT-এর মডেল কোড লিখুন, যেমন QE001 (৩ থেকে ১২টি ইংরেজি অক্ষর বা সংখ্যা)।'
    series = next((s['id'] for s in SERIES if s['id'] == raw('series')), None)
    if not series:
        errors['series'] = 'তালিকা থেকে সিরিজ বেছে নিন।'
    kind = next((k['id'] for k in KINDS if k['id'] == raw('kind')), None)
    if not kind:
        errors['kind'] = 'তালিকা থেকে ধরন বেছে নিন।'
    age = to_en_digits(raw('ageMin')).strip()
    if age and not (re.fullmatch(r'[0-9]{1,2}', age) and 3 <= int(age) <= 18):
        errors['ageMin'] = '৩ থেকে ১৮-এর মধ্যে লিখুন, অথবা খালি রাখুন।'

    kit = {
        'code': code,
        'nameBn': name('nameBn', 'বাংলা নাম লিখুন (১২০ অক্ষরের মধ্যে)।'),
        'name': name('name', 'ইংরেজি নাম লিখুন (১৬০ অক্ষরের মধ্যে)।'),
        'series': series or SERIES[0]['id'],
        'kind': kind or 'kit',
        'summaryBn': text('summaryBn', 10, 'এক-দুই বাক্যে কিটটির কথা লিখুন (৪০০ অক্ষরের মধ্যে)।'),
        'requiresBn': text('requiresBn', 0, '৩০০ অক্ষরের মধ্যে লিখুন।') or None,
        'ageMin': int(age) if age and 'ageMin' not in errors else None,
        'learnBn': lines('learnBn'),
        'specsBn': lines('specsBn'),
        'inTheBoxBn': lines('inTheBoxBn'),
        'active': raw('active') != 'no',
        'photo': None,  # set in save_kit, like morePhotos
        'morePhotos': [],
    }
    return kit, errors


def save_kit(form, files, before: dict | None) -> dict:
    """before: the kit as it is in the database now, or None to add a new one."""
    kit, errors = _kit_from_form(form, before['code'] if before else typed_code(form))
    upload = photo_from_form(files)
    if upload == 'bad':
        errors['photo'] = 'ছবিটি নেওয়া যায়নি। আবার বেছে নিন।'
    added = more_photos_from_form(files)
    remove = form.getlist('removeMore')
    kept = [i for i in (before['morePhotos'] if before else []) if i not in remove]
    if added == 'bad':
        errors['morePhotos'] = 'ছবিগুলো নেওয়া যায়নি। আবার বেছে নিন।'
    elif added == 'many' or len(kept) + len(added) > MORE_PHOTOS:
        errors['morePhotos'] = f'সর্বোচ্চ {to_bn_digits(MORE_PHOTOS)}টি ছবি রাখা যায়।'
    if upload == 'bad' or isinstance(added, str) or errors:
        again = ' ছবিও আবার বেছে নিতে হবে।' if (upload and upload != 'bad') or (isinstance(added, list) and added) else ''
        return _failed(f'কিছু তথ্য ঠিক নেই, তাই কিছুই সেভ হয়নি। লাল লেখাগুলো দেখুন।{again}', errors)

    old = _all_photos(before) if before else []
    if upload:
        main = store_photo(upload)
    elif form.get('removePhoto') == 'yes':
        main = None
    else:
        main = before['photo'] if before else None
    more = list(kept) + [store_photo(p) for p in added]
    # Without a main photo, the first of the others takes its place.
    ordered = list(dict.fromkeys([main, *more] if main else more))
    kit['photo'] = ordered[0] if ordered else None
    kit['morePhotos'] = ordered[1:]
    saved = False
    try:
        try:
            version = int(form.get('version', ''))
        except ValueError:
            version = -1
        saved = update_kit(kit, version) if before else insert_kit(kit)
    finally:
        # The photos that are not needed: the old ones, or the new ones if nothing was saved.
        now = _all_photos(kit)
        _drop_photos([i for i in old if i not in now] if saved else [i for i in now if i not in old])
    if not saved:
        return _failed(CHANGED) if before else _failed('কিছুই সেভ হয়নি।', {'code': f"{kit['code']} কোডের কিট আগে থেকেই আছে।"})
    refresh_site_data()
    return {'ok': True}


def remove_kit(form, kit: dict) -> dict:
    if form.get('confirm') != 'yes':
        return _failed('মুছে ফেলার আগে ঘরটিতে টিক দিন।')
    try:
        version = int(form.get('version', ''))
    except ValueError:
        version = -1
    if not delete_kit(kit['code'], version):
        return _failed(CHANGED)
    _drop_photos(_all_photos(kit))
    refresh_site_data()
    return {'ok': True}


def _all_photos(kit: dict) -> list[str]:
    return ([kit['photo']] if kit['photo'] else []) + list(kit['morePhotos'])


def _drop_photos(ids: list[str]) -> None:
    for photo_id in ids:
        try:
            retire_photo(photo_id)
        except Exception:  # noqa: BLE001
            log.exception('Photo not removed %s', photo_id)
