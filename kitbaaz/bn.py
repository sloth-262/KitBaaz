# Helpers for showing numbers and dates in Bangla, the way the browser's
# Intl.DateTimeFormat('bn-BD') shows them.

import math
import re
from datetime import datetime, timedelta, timezone

BN_DIGITS = '০১২৩৪৫৬৭৮৯'
_TO_EN = str.maketrans(BN_DIGITS, '0123456789')

DHAKA = timezone(timedelta(hours=6))  # Bangladesh has no daylight saving time

MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
MONTHS_SHORT = ['জানু', 'ফেব', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুল', 'আগ', 'সেপ', 'অক্টো', 'নভে', 'ডিসে']


def to_bn_digits(value) -> str:
    return re.sub(r'[0-9]', lambda m: BN_DIGITS[int(m.group())], str(value))


def to_en_digits(text: str) -> str:
    return str(text).translate(_TO_EN)


def js_round(x: float) -> int:
    """Math.round: halves go up."""
    return math.floor(x + 0.5)


def indian_grouping(n: int) -> str:
    """1234567 -> "12,34,567", like toLocaleString('en-IN')."""
    sign = '-' if n < 0 else ''
    digits = str(abs(n))
    if len(digits) <= 3:
        return sign + digits
    head, tail = digits[:-3], digits[-3:]
    groups = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    if head:
        groups.insert(0, head)
    return sign + ','.join(groups + [tail])


def format_tk(amount) -> str:
    """4500 -> "৳ ৪,৫০০"."""
    try:
        value = float(amount)
    except (TypeError, ValueError):
        value = 0.0
    if math.isnan(value):
        value = 0.0
    return f'৳ {to_bn_digits(indian_grouping(js_round(value)))}'


def parse_date(iso) -> datetime | None:
    """A date from the Sheet ("2026-12-08T03:05:00.000Z" or "2026-12-08"), in Dhaka time."""
    if not iso or not isinstance(iso, str):
        return None
    text = iso.strip()
    try:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', text):
            d = datetime.fromisoformat(text).replace(tzinfo=timezone.utc)  # like new Date('2026-12-08')
        else:
            d = datetime.fromisoformat(text.replace('Z', '+00:00'))
            if d.tzinfo is None:
                d = d.replace(tzinfo=DHAKA)
    except ValueError:
        return None
    return d.astimezone(DHAKA)


def date_long(iso) -> str:
    """"৮ ডিসেম্বর"."""
    d = parse_date(iso)
    return f'{to_bn_digits(d.day)} {MONTHS[d.month - 1]}' if d else ''


def date_short(iso) -> str:
    """"৮ ডিসে"."""
    d = parse_date(iso)
    return f'{to_bn_digits(d.day)} {MONTHS_SHORT[d.month - 1]}' if d else ''


def date_with_year(iso) -> str:
    """"৮ ডিসেম্বর, ২০২৬"."""
    d = parse_date(iso)
    return f'{to_bn_digits(d.day)} {MONTHS[d.month - 1]}, {to_bn_digits(d.year)}' if d else ''


def date_time_short(iso) -> str:
    """"৮ ডিসে, ৯:০৫ AM"."""
    d = parse_date(iso)
    if not d:
        return ''
    hour = d.hour % 12 or 12
    return f'{date_short(iso)}, {to_bn_digits(hour)}:{to_bn_digits(f"{d.minute:02d}")} {"AM" if d.hour < 12 else "PM"}'
