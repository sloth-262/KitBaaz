# Prices and settings for the admin page: read from and changed in the Google
# Sheet through the Apps Script (ADMIN_ACTIONS_ in apps-script/Code.gs). Server-only.

import re

from .admin_auth import check_password
from .admin_orders import sheet_error
from .bn import to_en_digits
from .order import normalize_phone
from .sheet import post_to_sheet
from .site import SITE
from .site_data import kit_list, refresh_site_data

CHANGED = 'এই পাতা খোলার পর তথ্য বদলে গেছে, তাই কিছুই সেভ হয়নি। নতুন তথ্য দেখে আবার করুন।'
INVALID = 'কিছু তথ্য ঠিক নেই, তাই কিছুই সেভ হয়নি। লাল লেখাগুলো দেখুন।'
BUSY = 'শিট এখন ব্যস্ত। এক মিনিট পরে আবার চেষ্টা করুন।'


def _failed(message: str, fields: dict | None = None) -> dict:
    return {'ok': False, 'message': message, 'fields': fields or {}}


# ---------------- prices ----------------


def load_prices(kits: list[dict]) -> dict:
    """What is typed in the Prices tab, by kit code. '' = price coming soon."""
    reply = post_to_sheet({'action': 'adminPrices', 'kits': kit_list(kits)})
    if not reply.get('ok') or not isinstance(reply.get('prices'), dict):
        raise sheet_error(reply.get('error'))
    return reply['prices']


def save_prices(form, kits: list[dict]) -> dict:
    """The form has price-CODE (typed) and was-CODE (what the page showed) for every
    kit. Only the changed ones are sent."""
    changes = []
    for kit in kits:
        code = kit['code']
        typed, was = form.get(f'price-{code}'), form.get(f'was-{code}')
        if typed is None or was is None:
            continue
        to = re.sub(r'[,\s৳]', '', to_en_digits(typed))
        if to != was.strip():
            changes.append({'code': code, 'from': was.strip(), 'to': to})
    if not changes:
        return {'ok': True, 'changed': 0}
    reply = post_to_sheet({'action': 'adminSavePrices', 'changes': changes})
    if reply.get('ok'):
        refresh_site_data()
        return {'ok': True, 'changed': len(changes)}
    codes = reply.get('fields') if isinstance(reply.get('fields'), list) else []
    if reply.get('error') == 'invalid':
        return _failed(INVALID, {c: 'পূর্ণ সংখ্যায় দাম লিখুন, যেমন 4500।' for c in codes})
    if reply.get('error') == 'changed':
        return _failed(CHANGED)
    if reply.get('error') == 'busy':
        return _failed(BUSY)
    raise sheet_error(reply.get('error'))


# ---------------- settings ----------------

DAYS_ERROR = '১ থেকে ১২০-এর মধ্যে লিখুন; সর্বোচ্চ দিন সর্বনিম্নের চেয়ে কম হবে না।'
MOBILE_ERROR = 'সঠিক মোবাইল নম্বর লিখুন, যেমন 01712345678।'

# The same keys as ADMIN_SETTINGS_ in Code.gs, which checks every value again.
# A field's kind: 'number', 'tel', 'text' (the default) or 'long'.
SETTING_GROUPS = [
    {
        'id': 'preorder',
        'title': 'প্রি-অর্ডার',
        'lead': 'নতুন অর্ডারে খাটবে। আগের অর্ডারের টাকার হিসাব বদলাবে না।',
        'fields': [
            {
                'key': 'preorderOpen',
                'label': 'নতুন অর্ডার নেওয়া',
                'error': 'তালিকা থেকে বেছে নিন।',
                'options': [
                    {'value': 'Yes', 'label': 'চালু'},
                    {'value': 'No', 'label': 'বন্ধ (ওয়েবসাইট নতুন অর্ডার নেবে না)'},
                ],
            },
            {'key': 'advancePercent', 'label': 'অগ্রিম (%)', 'kind': 'number', 'error': '১০ থেকে ৯০-এর মধ্যে লিখুন।'},
            {'key': 'daysMin', 'label': 'ডেলিভারি, সর্বনিম্ন দিন', 'kind': 'number', 'error': DAYS_ERROR},
            {'key': 'daysMax', 'label': 'ডেলিভারি, সর্বোচ্চ দিন', 'kind': 'number', 'error': DAYS_ERROR},
        ],
    },
    {
        'id': 'contact',
        'title': 'যোগাযোগ',
        'lead': 'ওয়েবসাইটে গ্রাহকেরা এগুলো দেখেন। কোনোটি না থাকলে খালি রাখুন।',
        'fields': [
            {'key': 'whatsapp', 'label': 'WhatsApp নম্বর', 'kind': 'tel', 'error': MOBILE_ERROR},
            {'key': 'phone', 'label': 'ফোন নম্বর', 'kind': 'tel', 'error': 'সঠিক ফোন নম্বর লিখুন।'},
            {'key': 'messenger', 'label': 'Messenger ইউজারনেম', 'hint': 'm.me/-এর পরের অংশ', 'error': 'শুধু ইংরেজি অক্ষর, সংখ্যা আর ডট (.)।'},
            {'key': 'facebook', 'label': 'Facebook পেজের লিংক', 'hint': 'রিভিউ চাওয়ার মেসেজেও যায়', 'error': 'https://www.facebook.com/ দিয়ে শুরু হওয়া লিংক দিন।'},
            {'key': 'email', 'label': 'ইমেইল', 'error': 'সঠিক ইমেইল লিখুন।'},
        ],
    },
    {
        'id': 'payment',
        'title': 'অগ্রিম নেওয়ার নম্বর ও অ্যাকাউন্ট',
        'lead': 'গ্রাহকেরা এখানে টাকা পাঠান, তাই সেভ করার আগে প্রতিটি সংখ্যা মিলিয়ে দেখুন। কোনো নম্বর খালি রাখলে ওয়েবসাইটে সেই মাধ্যমটি দেখাবে না।',
        'needsPassword': True,
        'fields': [
            {'key': 'bkash', 'label': 'বিকাশ নম্বর', 'kind': 'tel', 'error': MOBILE_ERROR},
            {'key': 'nagad', 'label': 'নগদ নম্বর', 'kind': 'tel', 'error': MOBILE_ERROR},
            {'key': 'rocket', 'label': 'রকেট নম্বর', 'kind': 'tel', 'hint': '১২ সংখ্যা: মোবাইল নম্বর + ১ সংখ্যা', 'error': 'সঠিক রকেট নম্বর লিখুন (১১ বা ১২ সংখ্যা)।'},
            {'key': 'bankName', 'label': 'ব্যাংকের নাম', 'error': '১০০ অক্ষরের মধ্যে লিখুন।'},
            {'key': 'accountName', 'label': 'অ্যাকাউন্টের নাম', 'error': '১০০ অক্ষরের মধ্যে লিখুন।'},
            {'key': 'accountNumber', 'label': 'অ্যাকাউন্ট নম্বর', 'kind': 'number', 'error': 'শুধু সংখ্যা লিখুন।'},
            {'key': 'branch', 'label': 'শাখা', 'error': '১০০ অক্ষরের মধ্যে লিখুন।'},
            {'key': 'routing', 'label': 'রাউটিং নম্বর', 'kind': 'number', 'error': 'রাউটিং নম্বর ৯ সংখ্যার।'},
            {'key': 'cardNumber', 'label': 'কার্ড নম্বর (ঐচ্ছিক)', 'kind': 'number', 'hint': 'ওয়েবসাইটে সবাই দেখতে পাবেন', 'error': 'সঠিক কার্ড নম্বর লিখুন।'},
            *(
                [
                    {
                        'key': 'qr',
                        'label': 'বাংলা QR-এর লেখা',
                        'kind': 'long',
                        'hint': 'আপনার বাংলা QR Google Lens দিয়ে স্ক্যান করে পুরো লেখাটি বসান (000201 দিয়ে শুরু)।',
                        'error': 'এটি সঠিক বাংলা QR নয়, বা কিছু অক্ষর বাদ পড়েছে। পুরো লেখাটি আবার কপি করুন।',
                    }
                ]
                if SITE['banglaQr']
                else []
            ),
        ],
    },
    {
        'id': 'alerts',
        'title': 'অ্যালার্ট ইমেইল',
        'lead': 'নতুন অর্ডার, পেমেন্ট আর প্রতিদিনের কাজের ইমেইল এখানে আসে।',
        'needsPassword': True,
        'fields': [{'key': 'alertEmail', 'label': 'ইমেইল', 'hint': 'একাধিক হলে কমা দিন (সর্বোচ্চ ৫টি)', 'error': 'সঠিক ইমেইল লিখুন।'}],
    },
    {
        'id': 'courier',
        'title': 'কুরিয়ার',
        'fields': [
            {
                'key': 'defaultCourier',
                'label': 'সাধারণত যে কুরিয়ার',
                'error': 'তালিকা থেকে বেছে নিন।',
                'options': [{'value': c, 'label': c} for c in ('Steadfast', 'Pathao', 'RedX')],
            },
            {'key': 'parcelWeight', 'label': 'এক কিটের ওজন, প্যাকেটসহ (কেজি)', 'kind': 'number', 'error': 'ওজন কেজিতে লিখুন, যেমন 1 বা 1.5।'},
        ],
    },
]


def load_settings() -> dict:
    reply = post_to_sheet({'action': 'adminSettings'})
    if not reply.get('ok') or not isinstance(reply.get('values'), dict) or not isinstance(reply.get('rev'), str):
        raise sheet_error(reply.get('error'))
    return {'values': reply['values'], 'rev': reply['rev']}


def save_settings(form, by: str) -> dict:
    """Saves one group. Only that group's fields are read from the form, so a group
    that needs the password cannot be changed through one that does not."""
    group = next((g for g in SETTING_GROUPS if g['id'] == form.get('group')), None)
    if not group:
        return _failed('ফর্মটি পড়া যায়নি। আবার চেষ্টা করুন।')
    if group.get('needsPassword'):
        check = check_password(form.get('password', ''))
        if check == 'locked':
            return _failed('অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।')
        if check == 'wrong':
            return _failed('কিছুই সেভ হয়নি।', {'password': 'অ্যাডমিন পাসওয়ার্ড ঠিক নয়।'})
    changes = {f['key']: _clean_setting(f, form[f['key']]) for f in group['fields'] if f['key'] in form}
    reply = post_to_sheet({'action': 'adminSaveSettings', 'rev': form.get('rev', ''), 'changes': changes, 'by': by}, 40)
    if reply.get('ok'):
        refresh_site_data()
        return {'ok': True, 'changed': len(reply['changed']) if isinstance(reply.get('changed'), list) else 0}
    if reply.get('error') == 'invalid':
        keys = reply.get('fields') if isinstance(reply.get('fields'), list) else []
        return _failed(INVALID, {f['key']: f['error'] for f in group['fields'] if f['key'] in keys})
    if reply.get('error') == 'changed':
        return _failed(CHANGED)
    if reply.get('error') == 'busy':
        return _failed(BUSY)
    raise sheet_error(reply.get('error'))


def _clean_setting(f: dict, raw: str) -> str:
    text = raw.strip()
    kind = f.get('kind')
    if kind == 'tel':
        return normalize_phone(text) or re.sub(r'[\s\-()]', '', to_en_digits(text))
    if kind == 'number':
        return to_en_digits(text)
    if kind == 'long':
        return re.sub(r'[\r\n\t]', '', text)
    # A pasted link instead of the username.
    if f['key'] == 'messenger':
        return re.sub(r'/$', '', re.sub(r'(?i)^(https?://)?(www\.)?(m\.me|facebook\.com)/', '', text))
    return text
