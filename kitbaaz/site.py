# Business-wide settings.
#
# Contact details and pre-order terms ("shop"). Shakil changes them at
# /admin/settings/ (kept in the Sheet's Settings tab); pages read them with
# get_shop() in kitbaaz/site_data.py. None = not known yet, and the site shows "শীঘ্রই".
#
# A shop is a dict:
#   whatsapp           international format without +, e.g. '8801XXXXXXXXX'
#   phone              e.g. '01XXXXXXXXX'
#   messengerUsername  the part after m.me/
#   facebookUrl, email
#   preorderOpen       False: no pre-order buttons, and the server refuses orders
#   advancePercent
#   deliveryDays       {'min': 10, 'max': 14}

from urllib.parse import quote

from .bn import to_bn_digits

SITE = {
    'name': 'KitBaaz',
    'tagline': 'সবার জন্য রোবোটিক্স',
    'email': 'kitbaaz@gmail.com',  # the shop's own address, sent to SSLCommerz
    # Used only to fill in the Sheet the first time, and if the Sheet has never
    # been reachable. Change the real values at /admin/settings/.
    # TODO: replace the WhatsApp number (a test number) with Shakil's here too.
    'defaults': {
        'whatsapp': '8801402329251',
        'phone': None,
        'messengerUsername': None,
        'facebookUrl': None,
        'email': 'kitbaaz@gmail.com',
        'preorderOpen': True,
        'advancePercent': 50,
        'deliveryDays': {'min': 10, 'max': 14},
    },
    # Ways to pay the advance. The numbers and bank details are NOT here: they
    # are kept only in the Sheet's Settings tab, and the thank-you page reads
    # them from there (/api/payment-info, kitbaaz/site_data.py). Kit prices work
    # the same way, from the Sheet's Prices tab.
    'payments': {
        # Offered only while SSLCommerz is set up (available_payments).
        'online': {'labelBn': 'অনলাইনে পেমেন্ট', 'howBn': 'বিকাশ, নগদ, রকেট, কার্ড বা ইন্টারনেট ব্যাংকিং'},
        'bkash': {'labelBn': 'বিকাশ', 'howBn': 'Send Money'},
        'nagad': {'labelBn': 'নগদ', 'howBn': 'Send Money'},
        'rocket': {'labelBn': 'রকেট', 'howBn': 'Send Money'},
        # Offered only while bangla_qr (below) is True and a valid "Bangla QR text" is
        # in the Sheet (available_payments).
        'qr': {'labelBn': 'বাংলা QR', 'howBn': 'যেকোনো ব্যাংক বা মোবাইল অ্যাপ দিয়ে স্ক্যান'},
        'bank': {'labelBn': 'ব্যাংক ট্রান্সফার', 'howBn': ''},
    },
    # Shakil does not want Bangla QR for now. False: not offered to customers, not in
    # the terms, and no field for it at /admin/settings/. True brings all of it back.
    'banglaQr': False,
    # While True, kits without a price use the test price (catalog.py, TEST_PRICE)
    # on the live site too, with a "test price, don't send money" notice, and their
    # orders are marked "website-test" in the Sheet's Source column.
    # TODO: set to False once Shakil confirms the real prices.
    'testPrices': True,
}


def uri_component(text: str) -> str:
    """encodeURIComponent, as the browser does it."""
    return quote(text, safe="!~*'()")


def payment_labels_bn(methods) -> list[str]:
    return [SITE['payments'][m]['labelBn'] for m in methods]


def whatsapp_link(shop: dict, text: str | None = None) -> str | None:
    if not shop.get('whatsapp'):
        return None
    return f"https://wa.me/{shop['whatsapp']}" + (f'?text={uri_component(text)}' if text else '')


def messenger_link(shop: dict) -> str | None:
    return f"https://m.me/{shop['messengerUsername']}" if shop.get('messengerUsername') else None


def days_bn(shop: dict) -> str:
    return f"{to_bn_digits(shop['deliveryDays']['min'])}–{to_bn_digits(shop['deliveryDays']['max'])}"


# Shop policies shown on /about, /terms, /refund and /privacy.
#
# TODO(Shakil): the wording and numbers are proposals until Shakil confirms
# them. While `confirmed` is False the pages show a "draft" notice, stay out of
# Google and are not linked from the footer, so they can be deployed and sent
# to him to read. Once he agrees, set `confirmed` to True, update `updated`, and
# deploy.
POLICY = {
    'confirmed': False,
    'updated': '2026-12-08',  # date the wording last changed (YYYY-MM-DD)
    # Shown on /about when set.
    'address': None,  # business address, e.g. 'বাসা ১২, রোড ৫, ধানমন্ডি, ঢাকা'
    'tradeLicence': None,  # trade licence number
    # Refund and cancellation (/refund).
    'damageReportHours': 48,  # time after delivery to report a damaged, wrong or incomplete kit
    'refundWorkingDays': 10,  # refunds are sent within this many working days
}

POLICY_PAGES = [
    {'href': '/about/', 'label': 'আমাদের সম্পর্কে'},
    {'href': '/terms/', 'label': 'শর্তাবলি'},
    {'href': '/refund/', 'label': 'ফেরত ও বাতিল নীতি'},
    {'href': '/privacy/', 'label': 'গোপনীয়তা নীতি'},
]


def policy_date_bn() -> str:
    from .bn import date_with_year

    return date_with_year(f"{POLICY['updated']}T12:00:00+06:00")
