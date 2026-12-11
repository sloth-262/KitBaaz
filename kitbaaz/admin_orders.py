# Orders for the admin page: read from and changed in the Google Sheet through
# the Apps Script (ADMIN_ACTIONS_ in apps-script/Code.gs). Server-only.

import re

from .bn import to_en_digits
from .order import normalize_phone
from .sheet import post_to_sheet

STATUSES = [
    {'id': 'Pre-order', 'label': 'প্রি-অর্ডার'},
    {'id': 'Advance received', 'label': 'অগ্রিম পাওয়া গেছে'},
    {'id': 'Ordered from supplier', 'label': 'ACEBOTT-এ অর্ডার করা'},
    {'id': 'In transit', 'label': 'বাংলাদেশের পথে'},
    {'id': 'Customs', 'label': 'কাস্টমসে'},
    {'id': 'Out for delivery', 'label': 'কুরিয়ারে'},
    {'id': 'Delivered', 'label': 'পৌঁছে গেছে'},
    {'id': 'Review asked', 'label': 'রিভিউ চাওয়া হয়েছে'},
    {'id': 'Cancelled', 'label': 'বাতিল'},
]


def status_label(status_id: str) -> str:
    return next((s['label'] for s in STATUSES if s['id'] == status_id), status_id)


# The same list as the daily summary email (waitingFor_ in Code.gs).
TASKS = [
    {'id': 'check', 'label': 'পেমেন্ট যাচাই করুন', 'hint': 'বিকাশ / নগদ / রকেট / ব্যাংক অ্যাপে টাকা মিলিয়ে দেখুন।'},
    {'id': 'order', 'label': 'ACEBOTT থেকে অর্ডার করুন', 'hint': 'অগ্রিম পাওয়া গেছে, কিট এখনো অর্ডার করা হয়নি।'},
    {'id': 'shipping', 'label': 'শিপিং ট্র্যাকিং নম্বর লিখুন', 'hint': 'ACEBOTT-এ অর্ডারের ৩ দিন পরেও নম্বর নেই।'},
    {'id': 'customs', 'label': 'কাস্টমসে আছে', 'hint': 'ছাড় পেলে কুরিয়ার বুক করুন।'},
    {'id': 'slow', 'label': 'অনেক দিন ধরে কুরিয়ারে', 'hint': 'কুরিয়ারের সাথে কথা বলুন।'},
    {'id': 'unpaid', 'label': 'অগ্রিম আসেনি', 'hint': 'গ্রাহককে মনে করিয়ে দিন, অথবা অর্ডার বাতিল করুন।'},
    {'id': 'review', 'label': 'রিভিউ চাওয়ার সময়', 'hint': 'WhatsApp-এ রিভিউ চেয়ে মেসেজ পাঠান।'},
]

COURIERS = ['Steadfast', 'Pathao', 'RedX']

FIELDS = [
    'customer', 'phone', 'address', 'quantity', 'price', 'advanceDue', 'advancePaid', 'notes',
    'supplierOrder', 'shipTracking', 'courier', 'courierId', 'eta', 'status',
]  # fmt: skip

FIELD_ERRORS = {
    'customer': 'নাম লিখুন (৮০ অক্ষরের মধ্যে)।',
    'phone': 'সঠিক মোবাইল নম্বর লিখুন, যেমন 01712345678।',
    'address': 'ঠিকানা লিখুন (৪০০ অক্ষরের মধ্যে)।',
    'quantity': 'পরিমাণ ১ বা তার বেশি হতে হবে।',
    'price': 'মোট দাম পূর্ণ সংখ্যায় লিখুন।',
    'advanceDue': 'অগ্রিম পূর্ণ সংখ্যায় লিখুন, মোট দামের বেশি নয়।',
    'advancePaid': 'টাকার পরিমাণ পূর্ণ সংখ্যায় লিখুন, মোট দামের বেশি নয়।',
    'notes': 'নোট অনেক বড় হয়ে গেছে।',
    'supplierOrder': 'নম্বরটি অনেক বড়।',
    'shipTracking': 'নম্বরটি অনেক বড়।',
    'courier': 'তালিকা থেকে কুরিয়ার বেছে নিন।',
    'courierId': 'নম্বরটি অনেক বড়।',
    'eta': 'সঠিক তারিখ দিন।',
    'status': 'তালিকা থেকে স্ট্যাটাস বেছে নিন।',
}


class OldScriptError(Exception):
    """The old Apps Script does not know the admin actions and answers as if it
    got a broken order."""


def sheet_error(error) -> Exception:
    return OldScriptError('Apps Script is not updated') if error == 'missing_order' else RuntimeError(f'Sheet refused: {error}')


def load_problem(err: Exception) -> str:
    if isinstance(err, OldScriptError):
        return 'Google Sheet-এর স্ক্রিপ্ট পুরোনো। নতুন Code.gs বসিয়ে আবার Deploy করুন (apps-script/README.md)।'
    return 'Google Sheet থেকে তথ্য আনা যায়নি। একটু পরে পাতাটি রিফ্রেশ করুন।'


def list_orders() -> list[dict]:
    reply = post_to_sheet({'action': 'adminOrders'})
    if not reply.get('ok') or not isinstance(reply.get('orders'), list):
        raise sheet_error(reply.get('error'))
    return reply['orders']


def get_order(order_id: str) -> dict | None:
    reply = post_to_sheet({'action': 'adminOrder', 'orderId': order_id})
    if reply.get('error') == 'not_found':
        return None
    if not reply.get('ok') or not reply.get('order'):
        raise sheet_error(reply.get('error'))
    return reply['order']


def update_order(order_id: str, form) -> dict:
    """Saves the fields that are in the form; the Sheet skips those that did not change."""
    changes = {field: _clean_field(field, form[field]) for field in FIELDS if field in form}
    return _result(post_to_sheet({'action': 'adminUpdate', 'orderId': order_id, 'rev': form.get('rev', ''), 'changes': changes}))


def book_courier(order_id: str, form) -> dict:
    if form.get('confirm') != 'yes':
        return {'ok': False, 'message': 'বুক করার আগে "মিলিয়ে দেখেছি" ঘরে টিক দিন।', 'fields': {}}
    courier = form.get('courier', '')
    # Longer wait: the Sheet asks the courier before it answers.
    return _result(post_to_sheet({'action': 'adminBook', 'orderId': order_id, 'rev': form.get('rev', ''), 'courier': courier}, 60))


def _clean_field(field: str, raw: str) -> str:
    text = raw.replace('\r\n', '\n').strip()
    if field == 'phone':
        return normalize_phone(text) or text
    if field in ('quantity', 'price', 'advanceDue', 'advancePaid'):
        return re.sub(r'[,\s৳]', '', to_en_digits(text))
    return text


def _result(reply: dict) -> dict:
    if reply.get('ok'):
        return {'ok': True}
    fields = {f: FIELD_ERRORS[f] for f in (reply.get('fields') or []) if f in FIELD_ERRORS} if isinstance(reply.get('fields'), list) else {}
    detail = f" ({reply['detail']})" if isinstance(reply.get('detail'), str) and reply['detail'] else ''
    messages = {
        'invalid': 'কিছু তথ্য ঠিক নেই। কিছুই সেভ হয়নি।',
        'changed': 'এই পাতা খোলার পর অর্ডারটি বদলে গেছে, তাই সেভ করা হয়নি। নতুন তথ্য দেখে আবার করুন।',
        'busy': 'শিট এখন ব্যস্ত। এক মিনিট পরে আবার চেষ্টা করুন।',
        'not_ready': f'এই অর্ডার এখন বুক করা যাবে না{detail}।',
        'courier_refused': f'কুরিয়ার বুকিং নেয়নি{detail}।',
    }
    message = messages.get(str(reply.get('error')))
    if not message:
        raise sheet_error(reply.get('error'))
    return {'ok': False, 'message': message, 'fields': fields}
