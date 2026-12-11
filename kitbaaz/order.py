# Order rules. The browser has the same rules in kitbaaz/static/js/rules.js for
# instant error messages; the server (/api/order) re-checks everything and sets
# the price. Change both together.

import math
import re

from .bn import to_bn_digits, to_en_digits

# online = SSLCommerz (confirmed automatically); the others are sent by hand and checked by Shakil.
PAYMENT_METHODS = ['online', 'bkash', 'nagad', 'rocket', 'qr', 'bank']

MAX_QUANTITY = 5


def normalize_phone(raw: str) -> str | None:
    """Accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX, with spaces or dashes,
    in English or Bangla digits. Returns 01XXXXXXXXX, or None if invalid."""
    digits = re.sub(r'[\s\-().]', '', to_en_digits(raw))
    if digits.startswith('+'):
        digits = digits[1:]
    if digits.startswith('880'):
        digits = '0' + digits[3:]
    return digits if re.fullmatch(r'01[3-9][0-9]{8}', digits) else None


def clean(value, max_len: int) -> str:
    return re.sub(r'\s+', ' ', value).strip()[:max_len] if isinstance(value, str) else ''


def js_number(text: str) -> float:
    """Number(text) in JavaScript: '' is 0, anything unreadable is NaN."""
    t = text.strip()
    if t == '':
        return 0.0
    try:
        return float(t)
    except ValueError:
        return math.nan


def validate_order(raw: dict, orderable_kits: list[str]) -> tuple[dict, dict]:
    """Reads raw form values, returns cleaned input and Bangla error messages."""
    errors: dict[str, str] = {}

    name = clean(raw.get('name'), 80)
    if len(name) < 2:
        errors['name'] = 'আপনার নাম লিখুন।'

    phone_raw = clean(raw.get('phone'), 30)
    phone = normalize_phone(phone_raw)
    if not phone:
        errors['phone'] = 'সঠিক মোবাইল নম্বর লিখুন, যেমন ০১৭১২৩৪৫৬৭৮।'

    district = clean(raw.get('district'), 40)
    if len(district) < 2:
        errors['district'] = 'জেলার নাম লিখুন।'

    address = clean(raw.get('address'), 300)
    if len(address) < 10:
        errors['address'] = 'পূর্ণ ঠিকানা লিখুন (বাসা, রোড, এলাকা)।'

    kit = clean(raw.get('kit'), 40)
    if kit not in orderable_kits:
        errors['kit'] = 'একটি কিট বেছে নিন।'

    quantity = js_number(to_en_digits(str(raw.get('quantity') if raw.get('quantity') is not None else '')))
    if math.isnan(quantity) or quantity != int(quantity) or quantity < 1 or quantity > MAX_QUANTITY:
        errors['quantity'] = f'পরিমাণ ১ থেকে {to_bn_digits(MAX_QUANTITY)}-এর মধ্যে হতে হবে।'
        quantity_out = quantity
    else:
        quantity_out = int(quantity)

    payment = clean(raw.get('payment'), 10)
    if payment not in PAYMENT_METHODS:
        errors['payment'] = 'অগ্রিম পেমেন্টের মাধ্যম বেছে নিন।'

    note = clean(raw.get('note'), 300)

    return (
        {
            'name': name,
            'phone': phone or phone_raw,
            'district': district,
            'address': address,
            'kit': kit,
            'quantity': quantity_out,
            'payment': payment,
            'note': note,
        },
        errors,
    )


def order_totals(unit_price: int, quantity: int, advance_percent: int) -> dict:
    total = unit_price * quantity
    advance = math.ceil(total * advance_percent / 100)
    return {'total': total, 'advance': advance, 'balance': total - advance}


# ---------------- payment claims (thank-you page) ----------------
#
# For mobile wallets the customer gives the TrxID and the number they paid from.
# For a bank transfer there is no phone number in the bank's message, so they
# give the bank's reference number and the sender's name and bank instead.
# A Bangla QR payment works the same way: the app's transaction ID, and which
# app and account it was paid from.
# The Sheet re-checks these against the payment method saved on the order.

ORDER_ID_PATTERN = re.compile(r'^KB-[A-Z0-9-]{4,20}$')


def order_id_ok(order_id: str) -> bool:
    return bool(ORDER_ID_PATTERN.fullmatch(order_id))


def normalize_trx_id(raw: str) -> str:
    """bKash, Nagad and Rocket transaction IDs are letters and digits, e.g. 9K3L2M1N0P."""
    return re.sub(r'[\s\-]', '', to_en_digits(raw)).upper()


def _normalize_bank_ref(raw: str) -> str:
    """Bank references can contain dashes or slashes; keep them, drop spaces."""
    return re.sub(r'\s', '', to_en_digits(raw)).upper()


def _normalize_rocket(raw: str) -> str | None:
    """Rocket account numbers are the mobile number plus one check digit (12 digits)."""
    digits = re.sub(r'[\s\-().]', '', to_en_digits(raw))
    return digits if re.fullmatch(r'01[3-9][0-9]{9}', digits) else normalize_phone(raw)


def validate_payment_claim(raw: dict) -> tuple[dict, dict]:
    errors: dict[str, str] = {}
    method = clean(raw.get('method'), 10)
    base = {'orderId': clean(raw.get('orderId'), 30).upper(), 'key': clean(raw.get('key'), 40).lower()}

    # Bank transfers and Bangla QR payments (made from any bank or wallet app)
    # have IDs in many formats, and the sender is described in words.
    if method in ('bank', 'qr'):
        qr = method == 'qr'
        trx_id = _normalize_bank_ref(clean(raw.get('trxId'), 40))
        if not re.fullmatch(r'[A-Z0-9][A-Z0-9/-]{3,29}', trx_id):
            errors['trxId'] = (
                'পেমেন্টের পর অ্যাপে বা SMS-এ যে ট্রানজেকশন আইডি পেয়েছেন, সেটি লিখুন।'
                if qr
                else 'ব্যাংকের রসিদ বা অ্যাপে থাকা ট্রানজেকশন / রেফারেন্স নম্বর লিখুন।'
            )
        paid_from = clean(raw.get('paidFrom'), 80)
        if len(paid_from) < 3 or re.match(r'[=+\-@]', paid_from):
            errors['paidFrom'] = (
                'কোন অ্যাপ থেকে আর কোন নম্বর বা অ্যাকাউন্ট থেকে পাঠিয়েছেন, লিখুন।'
                if qr
                else 'যার অ্যাকাউন্ট থেকে পাঠিয়েছেন তার নাম আর ব্যাংকের নাম লিখুন।'
            )
        return {**base, 'trxId': trx_id, 'paidFrom': paid_from}, errors

    trx_id = normalize_trx_id(clean(raw.get('trxId'), 40))
    if not re.fullmatch(r'[A-Z0-9]{6,20}', trx_id):
        errors['trxId'] = 'সঠিক TrxID লিখুন (পেমেন্টের SMS-এ পাবেন)।'
    paid_from_raw = clean(raw.get('paidFrom'), 30)
    paid_from = _normalize_rocket(paid_from_raw) if method == 'rocket' else normalize_phone(paid_from_raw)
    if not paid_from:
        errors['paidFrom'] = 'যে নম্বর থেকে টাকা পাঠিয়েছেন, সেটি লিখুন।'
    return {**base, 'trxId': trx_id, 'paidFrom': paid_from or paid_from_raw}, errors
