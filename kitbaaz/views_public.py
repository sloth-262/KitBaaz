# The pages customers see. Each is made on every visit, so kits, prices and
# settings follow the admin page (through the cached copy in site_data.py).

import json
import logging

from flask import Blueprint, Response, abort, render_template, request

from .admin_auth import current_admin
from .bn import date_long, to_bn_digits
from .catalog import advance_amount, orderable_products, series_groups, with_price
from .kits import read_kit
from .order import MAX_QUANTITY
from .photos import read_photo
from .settings import PUBLIC_TURNSTILE_SITE_KEY
from .site import SITE, days_bn, messenger_link, payment_labels_bn, whatsapp_link
from .site_data import available_payments, get_kits, get_prices, get_shop
from .track import courier_tracking_url, format_tracking_id, get_tracking, normalize_tracking_id, shipment_tracking_url

log = logging.getLogger(__name__)
bp = Blueprint('public', __name__)


@bp.get('/')
def home():
    shop = get_shop()
    advance = to_bn_digits(shop['advancePercent'])
    days = days_bn(shop)
    kits = get_kits()
    steps = [
        {'title': 'কিট বেছে নিন', 'text': 'পছন্দের কিট বেছে নিয়ে প্রি-অর্ডার ফর্মটি পূরণ করুন।'},
        {
            'title': f'{advance}% অগ্রিম দিন',
            'text': 'বিকাশ, নগদ, রকেট বা ব্যাংকের মাধ্যমে অগ্রিম পাঠান। আমরা ফোনে নিশ্চিত করব।',
        },
        {'title': 'বাসায় কিট পৌঁছাবে', 'text': f'অর্ডার নিশ্চিত হওয়ার {days} দিনের মধ্যে কিট আপনার ঠিকানায়।'},
    ]
    trust = [
        {'title': 'স্বচ্ছ প্রি-অর্ডার', 'text': 'অর্ডারের প্রতিটি ধাপে আপনাকে আপডেট জানানো হবে।'},
        {'title': f'মাত্র {advance}% অগ্রিম', 'text': 'পুরো টাকা আগে দিতে হবে না।'},
        {'title': 'সরাসরি যোগাযোগ', 'text': 'ফোন, WhatsApp বা Messenger-এ যেকোনো প্রশ্ন করুন।'},
    ]
    return render_template(
        'index.html',
        shop=shop,
        days=days,
        kits=kits,
        groups=series_groups(kits),
        prices=get_prices(),
        wa=whatsapp_link(shop, 'আসসালামু আলাইকুম, KitBaaz-এর কিট সম্পর্কে জানতে চাই।'),
        messenger=messenger_link(shop),
        steps=steps,
        trust=trust,
    )


@bp.get('/kits/<slug>/')
def kit_page(slug: str):
    """/kits/<slug>/?preview shows a signed-in admin the kit as it is saved right
    now, hidden ones too."""
    preview = 'preview' in request.args and current_admin() is not None
    kit = read_kit(slug) if preview else next((k for k in get_kits() if k['slug'] == slug), None)
    if not kit:
        abort(404)

    shop = get_shop()
    advance_pct = to_bn_digits(shop['advancePercent'])
    days = days_bn(shop)
    orderable = with_price(kit, get_prices())  # includes the test price while SITE['testPrices'] is on
    payments = ', '.join(payment_labels_bn(available_payments()))
    faqs = [
        {
            'q': 'কিট হাতে পেতে কতদিন লাগবে?',
            'a': f'অগ্রিম পাওয়ার পর {days} দিনের মধ্যে কিট আপনার ঠিকানায় পৌঁছে দেওয়া হবে। প্রতিটি ধাপে আপনাকে জানানো হবে।',
        },
        {
            'q': 'অগ্রিম কেন দিতে হবে?',
            'a': f'কিটগুলো প্রি-অর্ডারে আনা হয়। আপনার অগ্রিম পেলে আমরা কিটটি আপনার জন্য অর্ডার করি। অগ্রিম মোট দামের {advance_pct}%।',
        },
        {
            'q': 'অগ্রিম কীভাবে দেব?',
            'a': f'{payments}-এর মাধ্যমে দিতে পারবেন। অর্ডার ফর্ম জমা দেওয়ার পর পেমেন্টের বিস্তারিত দেখানো হবে।',
        },
    ]
    if kit['ageMin'] is not None:
        faqs.append({'q': 'কিটটি কোন বয়সের জন্য?', 'a': f"{to_bn_digits(kit['ageMin'])} বছর ও তার বেশি বয়সী সবার জন্য।"})

    html = render_template(
        'kit.html',
        kit=kit,
        preview=preview,
        shop=shop,
        advance_pct=advance_pct,
        days=days,
        orderable=orderable,
        price=orderable['price'] if orderable else None,
        advance=advance_amount(orderable['price'], shop['advancePercent']) if orderable else None,
        order_href=f"/order/?kit={kit['slug']}",
        wa=whatsapp_link(shop, f"আসসালামু আলাইকুম, {kit['nameBn']} ({kit['code']}) সম্পর্কে জানতে চাই।"),
        price_wa=whatsapp_link(shop, f"আসসালামু আলাইকুম, {kit['nameBn']} ({kit['code']})-এর দাম জানতে চাই।"),
        can_order=shop['preorderOpen'] and bool(orderable),
        payments=payments,
        faqs=faqs,
    )
    response = Response(html)
    if preview:
        response.headers['cache-control'] = 'private, no-store'
    return response


@bp.get('/order/')
def order_page():
    shop = get_shop()
    kits = orderable_products(get_kits(), get_prices()) if shop['preorderOpen'] else []
    return render_template(
        'order.html',
        shop=shop,
        kits=kits,
        payments=available_payments(),
        advance_pct=to_bn_digits(shop['advancePercent']),
        days=days_bn(shop),
        kit_data=json.dumps([{'slug': k['slug'], 'price': k['price']} for k in kits]),
        wa=whatsapp_link(shop, 'আসসালামু আলাইকুম, প্রি-অর্ডার করতে চাই।'),
        max_quantity=MAX_QUANTITY,
        turnstile_key=PUBLIC_TURNSTILE_SITE_KEY(),
    )


@bp.get('/thanks/')
def thanks_page():
    kits = get_kits()
    prices = get_prices()
    shop = get_shop()

    # This order's own percent, from the link: the setting may have changed since.
    def number(key: str) -> float:
        try:
            return float(request.args.get(key, ''))
        except ValueError:
            return 0.0

    total, advance = number('total'), number('advance')
    if total > 0 and advance > 0 and advance <= total:
        from .bn import js_round

        pct = js_round(100 * advance / total)
    else:
        pct = shop['advancePercent']
    page_data = json.dumps(
        {
            'payments': SITE['payments'],
            'kits': {k['slug']: k['nameBn'] for k in kits},
            'whatsapp': shop['whatsapp'],
        },
        ensure_ascii=False,
    )
    return render_template(
        'thanks.html',
        advance_pct=to_bn_digits(pct),
        days=days_bn(shop),
        wa=whatsapp_link(shop),
        page_data=page_data,
        test_price=any(k['testPrice'] for k in orderable_products(kits, prices)),
    )


# The customer's journey. "Review asked" is after delivery, so it shows as Delivered.
TRACK_STEPS = [
    {'status': 'Advance received', 'label': 'অগ্রিম পাওয়া গেছে, অর্ডার নিশ্চিত'},
    {'status': 'Ordered from supplier', 'label': 'সরবরাহকারীর কাছে অর্ডার করা হয়েছে'},
    {'status': 'In transit', 'label': 'বাংলাদেশের পথে'},
    {'status': 'Customs', 'label': 'কাস্টমসে'},
    {'status': 'Out for delivery', 'label': 'কুরিয়ারে, আপনার ঠিকানার পথে'},
    {'status': 'Delivered', 'label': 'পৌঁছে গেছে'},
]


@bp.get('/track/')
def track_page():
    """/track/?t=TRACKINGID. The Tracking ID comes in the WhatsApp message Shakil
    sends once the advance is confirmed."""
    shop = get_shop()
    raw = request.args.get('t')
    tracking_id = normalize_tracking_id(raw)
    order, failed = None, False
    if tracking_id:
        try:
            order = get_tracking(tracking_id)
        except Exception:  # noqa: BLE001
            log.exception('Tracking lookup failed')
            failed = True

    current = -1
    if order:
        status = 'Delivered' if order.get('status') == 'Review asked' else order.get('status')
        current = next((i for i, s in enumerate(TRACK_STEPS) if s['status'] == status), -1)
    cancelled = bool(order) and order.get('status') == 'Cancelled'
    steps = []
    for i, s in enumerate(TRACK_STEPS):
        when = [h['date'] for h in (order or {}).get('history', []) if h.get('status') == s['status']]
        state = 'done' if i < current else 'current' if i == current else 'next'
        steps.append({**s, 'state': state, 'when': date_long(when[-1]) if when else None})

    eta = None
    if order and order.get('eta'):
        start, end = date_long(order['eta']['from']), date_long(order['eta']['to'])
        eta = end if start == end else f'{start} – {end}'

    ship_url = shipment_tracking_url(order['shipTracking']) if order and order.get('shipTracking') else None
    courier_url = (
        courier_tracking_url(order['courier'], order['courierId']) if order and order.get('courier') and order.get('courierId') else None
    )
    wa = whatsapp_link(
        shop, f"আমার অর্ডার {order['orderId']} (ট্র্যাকিং আইডি {order['trackingId']}) সম্পর্কে জানতে চাই।" if order else None
    )
    html = render_template(
        'track.html',
        shop=shop,
        raw=raw,
        tracking_id=tracking_id,
        shown_id=format_tracking_id(tracking_id) if tracking_id else (raw or ''),
        order=order,
        failed=failed,
        cancelled=cancelled,
        steps=steps,
        eta=eta,
        ship_url=ship_url,
        courier_url=courier_url,
        wa=wa,
        delivered=current == len(TRACK_STEPS) - 1,
        # Arrived straight from a successful online payment (/api/pay/success).
        just_paid=request.args.get('paid') == '1' and bool(order) and not cancelled,
        date_long=date_long,
    )
    response = Response(html)
    response.headers['cache-control'] = 'private, no-store'
    return response


# ---------------- policy pages ----------------


def _policy(template: str, **extra):
    shop = get_shop()
    return render_template(
        template,
        shop=shop,
        advance=to_bn_digits(shop['advancePercent']),
        days=days_bn(shop),
        here=request.path if request.path.endswith('/') else request.path + '/',
        **extra,
    )


@bp.get('/about/')
def about():
    shop = get_shop()
    return _policy(
        'policy/about.html',
        wa=whatsapp_link(shop, 'আসসালামু আলাইকুম, KitBaaz-এর কিট সম্পর্কে জানতে চাই।'),
        messenger=messenger_link(shop),
    )


@bp.get('/terms/')
def terms():
    return _policy('policy/terms.html', wa=whatsapp_link(get_shop()))


@bp.get('/refund/')
def refund():
    return _policy('policy/refund.html', wa=whatsapp_link(get_shop(), 'আমার অর্ডার বাতিল / টাকা ফেরত নিয়ে কথা বলতে চাই। অর্ডার নম্বর: '))


@bp.get('/privacy/')
def privacy():
    return _policy('policy/privacy.html', wa=whatsapp_link(get_shop()))


# ---------------- photos ----------------


@bp.get('/photos/<file>')
def photo(file: str):
    """The kit photos uploaded on the admin page (kitbaaz/photos.py)."""
    data = read_photo(file)
    if data is None:
        return Response('Not found', 404, headers={'cache-control': 'no-store'})
    return Response(
        data,
        mimetype='image/jpeg',
        headers={
            'cache-control': 'public, max-age=31536000, immutable',  # a file never changes: see photos.py
            'x-content-type-options': 'nosniff',
        },
    )
