# The kit catalogue's shape and rules. The kits themselves are in the database
# (kitbaaz/kits.py), where Shakil edits them at /admin/kits/. Prices are in the
# Google Sheet's Prices tab.
#
# A kit is a dict:
#   code        supplier model code, e.g. QE001. Never changes: prices and orders use it
#   slug        the code in lower case, used in the page address: /kits/<slug>/
#   name        English name
#   nameBn      Bangla name shown on the site
#   series      an id from SERIES
#   kind        'kit', 'expansion' or 'accessory' (the last two need another kit)
#   requiresBn  what the customer also needs, for expansions and accessories, or None
#   summaryBn
#   ageMin      None = not stated by the supplier
#   photo       id of the uploaded photo (kitbaaz/photos.py); None = placeholder
#   morePhotos  ids of more photos, for the kit page; only used when there is a main photo
#   inTheBoxBn  list; empty = not confirmed yet
#   learnBn     what people do and learn with this kit; empty = section hidden
#   specsBn     board, coding, tutorial facts; empty = section hidden
#   active      False hides the kit from the site

import math

from . import settings
from .site import SITE

SERIES = [
    {
        'id': 'explorer',
        'nameBn': 'এক্সপ্লোরার সিরিজ',
        'leadBn': 'গল্পের মতো মিশনে শেখা: স্মার্ট কার, স্মার্ট হোম, খামার আর আবহাওয়া স্টেশন।',
    },
    {'id': 'microbit', 'nameBn': 'micro:bit কিট', 'leadBn': 'micro:bit বোর্ড দিয়ে কোডিংয়ের সহজ শুরু।'},
    {
        'id': 'inventor',
        'nameBn': 'ইনভেন্টর সিরিজ',
        'leadBn': 'রোবট বানিয়ে চালানো: মাকড়সা রোবট, হাঁটা রোবট, রোবট আর্ম আর AI রোবট।',
    },
    {
        'id': 'maker',
        'nameBn': 'মেকার সিরিজ',
        'leadBn': 'ইলেকট্রনিক্স ও প্রোগ্রামিংয়ের মজবুত ভিত্তি গড়ার কিট।',
    },
    {
        'id': 'education',
        'nameBn': 'স্কুলের জন্য এডুকেশন সিরিজ',
        'leadBn': 'ক্লাসে পড়ানোর জন্য: টেক্সটবুক আর টিচিং স্লাইডসহ ধাপে ধাপে পাঠ।',
    },
]

KINDS = [
    {'id': 'kit', 'nameBn': 'কিট'},
    {'id': 'expansion', 'nameBn': 'এক্সপ্যানশন প্যাক'},
    {'id': 'accessory', 'nameBn': 'অ্যাকসেসরি'},
]


def in_series(kits: list[dict], series: str) -> list[dict]:
    return [k for k in kits if k['series'] == series]


def series_groups(kits: list[dict]) -> list[dict]:
    groups = [{**s, 'kits': in_series(kits, s['id'])} for s in SERIES]
    return [g for g in groups if g['kits']]


# This kit may use the test price while it has no price of its own, so the order
# form can be tried end to end: always during local development, and on the live
# site while SITE['testPrices'] is True.
TEST_PRICE = 4500
TEST_PRICE_KIT = 'QE001'


def test_prices_on() -> bool:
    return settings.DEV or SITE['testPrices']


def with_price(kit: dict, prices: dict) -> dict | None:
    """The kit with the price a customer pays (price, testPrice), or None while it cannot be ordered."""
    price = prices.get(kit['code'])
    if price:
        return {**kit, 'price': price, 'testPrice': False}
    if kit['code'] == TEST_PRICE_KIT and test_prices_on():
        return {**kit, 'price': TEST_PRICE, 'testPrice': True}
    return None


def orderable_products(kits: list[dict], prices: dict) -> list[dict]:
    return [o for o in (with_price(k, prices) for k in kits) if o]


def advance_amount(price: int, percent: int) -> int:
    return math.ceil(price * percent / 100)
