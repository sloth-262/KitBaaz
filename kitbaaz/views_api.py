# The order form, payment details and online payment callbacks.

import logging
import random
import string
from datetime import datetime, timezone
from urllib.parse import urlencode

import requests
from flask import Blueprint, Response, jsonify, redirect, request

from . import settings
from .catalog import orderable_products
from .order import order_id_ok, order_totals, validate_order, validate_payment_claim
from .payments import record_payment, remember_attempt
from .sheet import NotConfiguredError, claim_key, claim_key_matches, link_secret, post_to_sheet, sheet_configured
from .site_data import available_payments, get_kits, get_prices, get_shop, get_site_data
from .sslcommerz import MIN_PAYMENT, new_tran_id, sslcommerz_configured, start_payment

log = logging.getLogger(__name__)
bp = Blueprint('api', __name__)


def _see_other(location: str):
    return redirect(location, 303)


def _raw_body() -> dict | None:
    """The posted form or JSON as a dict, or None if it cannot be read."""
    try:
        if 'application/json' in (request.headers.get('content-type') or ''):
            data = request.get_json(force=True, silent=False)
            return data if isinstance(data, dict) else None
        return request.form.to_dict()
    except Exception:  # noqa: BLE001
        return None


# ---------------- the pre-order form ----------------
#
# Receives the pre-order form, re-checks it, sets the price on the server,
# and forwards the order to the Google Sheet (Apps Script web app).
#
# Works with JavaScript (fetch, JSON reply) and without it (normal form
# post, redirect to the thank-you page or back to the form).

ORDER_MESSAGES = {
    'bad_request': 'ফর্মটি পড়া যায়নি। আবার চেষ্টা করুন।',
    'invalid': 'কিছু তথ্য ঠিক নেই। লাল চিহ্নিত ঘরগুলো দেখুন।',
    'spam': 'যাচাই করা যায়নি। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।',
    'closed': 'প্রি-অর্ডার এখন বন্ধ আছে, তাই অর্ডারটি নেওয়া হয়নি।',
    'unavailable': 'এই মুহূর্তে অর্ডার নেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা আমাদের ফোন করুন।',
    'server': 'অর্ডারটি জমা দেওয়া যায়নি। একটু পরে আবার চেষ্টা করুন, অথবা আমাদের ফোন করুন।',
}


@bp.post('/api/order', strict_slashes=False)
def order():
    wants_json = 'application/json' in (request.headers.get('accept') or '')

    def fail(status: int, code: str, field_errors: dict | None = None, kit: str | None = None):
        if wants_json:
            body = {'ok': False, 'error': code, 'message': ORDER_MESSAGES[code]}
            if field_errors is not None:
                body['fieldErrors'] = field_errors
            return jsonify(body), status
        back = {'error': code}
        if kit:
            back['kit'] = kit
        return _see_other(f'/order/?{urlencode(back)}')

    raw = _raw_body()
    if raw is None:
        return fail(400, 'bad_request')

    # Hidden field that people never see; bots tend to fill it in.
    if isinstance(raw.get('website'), str) and raw['website'].strip() != '':
        return fail(400, 'spam')

    secret = settings.TURNSTILE_SECRET_KEY()
    if secret and not _verify_turnstile(secret, str(raw.get('cf-turnstile-response') or ''), request.remote_addr or ''):
        return fail(400, 'spam')

    shop = get_shop()
    if not shop['preorderOpen']:
        return fail(409, 'closed')

    # Kits and prices come from here, never from the form.
    kits = orderable_products(get_kits(), get_prices())
    data, errors = validate_order(raw, [k['slug'] for k in kits])
    if errors:
        return fail(422, 'invalid', errors, data['kit'])
    if data['payment'] not in available_payments():
        return fail(422, 'invalid', {'payment': 'এই মাধ্যমটি এখন চালু নেই। অন্য একটি মাধ্যম বেছে নিন।'}, data['kit'])

    kit = next(k for k in kits if k['slug'] == data['kit'])
    totals = order_totals(kit['price'], data['quantity'], shop['advancePercent'])
    order = {
        'createdAt': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'source': 'website-test' if kit['testPrice'] else 'website',  # test-price orders are easy to spot and delete
        'name': data['name'],
        'phone': data['phone'],
        'district': data['district'],
        'address': data['address'],
        'kit': kit['code'],
        'kitName': kit['name'],
        'kitNameBn': kit['nameBn'],
        'quantity': data['quantity'],
        'unitPrice': kit['price'],
        'total': totals['total'],
        'advance': totals['advance'],
        'balance': totals['balance'],
        'payment': data['payment'],
        'note': data['note'],
    }

    try:
        order_id = _save_order(order)
    except Exception as err:  # noqa: BLE001
        log.exception('Order could not be saved')
        not_set_up = isinstance(err, NotConfiguredError)
        return fail(503 if not_set_up else 502, 'unavailable' if not_set_up else 'server')

    thanks = urlencode(
        {
            'id': order_id,
            'k': claim_key(link_secret(), order_id),  # lets the customer add a TrxID later
            'kit': kit['slug'],
            'qty': str(data['quantity']),
            'total': str(totals['total']),
            'advance': str(totals['advance']),
            'pay': data['payment'],
        }
    )
    if wants_json:
        return jsonify({'ok': True, 'orderId': order_id, 'redirect': f'/thanks/?{thanks}'})
    return _see_other(f'/thanks/?{thanks}')


def _save_order(order: dict) -> str:
    if not sheet_configured() and settings.DEV:
        # No Sheet connected yet: pretend, so the form can be tested locally.
        order_id = 'KB-DEV-' + ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
        log.info('[dev] Order not sent anywhere (ORDER_WEBHOOK_URL is not set): %s %s', order_id, order)
        return order_id
    data = post_to_sheet({'order': order})
    if not data.get('ok') or not isinstance(data.get('orderId'), str):
        raise RuntimeError(f"Sheet webhook rejected the order: {data.get('error') or 'no order ID'}")
    return data['orderId']


def _verify_turnstile(secret: str, token: str, ip: str) -> bool:
    if not token:
        return False
    try:
        body = {'secret': secret, 'response': token}
        if ip:
            body['remoteip'] = ip
        res = requests.post('https://challenges.cloudflare.com/turnstile/v0/siteverify', data=body, timeout=10)
        return res.json().get('success') is True
    except Exception:  # noqa: BLE001
        log.exception('Turnstile check failed')
        return False


# ---------------- payment details for the thank-you page ----------------


@bp.get('/api/payment-info', strict_slashes=False)
def payment_info():
    """Where to send the advance. The numbers and bank details live only in the
    Sheet's Settings tab; site_data.py reads and caches them."""
    payments = get_site_data()['payments']
    # payments = None: no Sheet or not reachable yet; the page says "we will call you".
    response = jsonify({'ok': True, 'payments': payments})
    response.headers['cache-control'] = 'no-store'
    return response


# ---------------- "I paid the advance" ----------------
#
# The customer says so from the thank-you page: records the TrxID and the number
# they paid from (for a bank transfer: the bank reference and the sender's name
# and bank) on their order row. Never changes the status; Shakil checks it in the
# bKash / Nagad / Rocket app or bank statement himself.

CLAIM_MESSAGES = {
    'bad_request': 'তথ্যটি পড়া যায়নি। আবার চেষ্টা করুন।',
    'invalid': 'কিছু তথ্য ঠিক নেই। লাল চিহ্নিত ঘরগুলো দেখুন।',
    'bad_link': 'এই লিংক থেকে পেমেন্টের তথ্য দেওয়া যাচ্ছে না। TrxID আমাদের WhatsApp বা ফোনে জানান।',
    'mismatch': 'তথ্যটি আপনার বেছে নেওয়া পেমেন্ট মাধ্যমের সাথে মিলছে না। TrxID আমাদের WhatsApp বা ফোনে জানান।',
    'not_found': 'অর্ডারটি খুঁজে পাওয়া যায়নি। TrxID আমাদের WhatsApp বা ফোনে জানান।',
    'cancelled': 'এই অর্ডারটি বাতিল করা হয়েছে। প্রশ্ন থাকলে আমাদের জানান।',
    'server': 'তথ্যটি জমা দেওয়া যায়নি। একটু পরে আবার চেষ্টা করুন, অথবা TrxID আমাদের WhatsApp বা ফোনে জানান।',
}

# bad_trx_id / bad_phone here mean the claim passed the site's checks for one
# method but the order was placed with another (e.g. a phone number on a bank order).
SHEET_ERRORS = {'not_found': 'not_found', 'cancelled': 'cancelled', 'bad_trx_id': 'mismatch', 'bad_phone': 'mismatch'}


@bp.post('/api/payment', strict_slashes=False)
def payment_claim():
    def fail(status: int, code: str, field_errors: dict | None = None):
        body = {'ok': False, 'error': code, 'message': CLAIM_MESSAGES[code]}
        if field_errors is not None:
            body['fieldErrors'] = field_errors
        return jsonify(body), status

    raw = _raw_body()
    if raw is None:
        return fail(400, 'bad_request')
    if isinstance(raw.get('website'), str) and raw['website'].strip() != '':
        return fail(400, 'bad_request')

    claim, errors = validate_payment_claim(raw)
    if errors:
        return fail(422, 'invalid', errors)

    try:
        if not order_id_ok(claim['orderId']) or not claim_key_matches(link_secret(), claim['orderId'], claim['key']):
            return fail(403, 'bad_link')

        if not sheet_configured() and settings.DEV:
            log.info('[dev] Payment claim not sent anywhere (ORDER_WEBHOOK_URL is not set): %s', claim)
            return jsonify({'ok': True})

        data = post_to_sheet(
            {'action': 'payment', 'payment': {'orderId': claim['orderId'], 'trxId': claim['trxId'], 'paidFrom': claim['paidFrom']}}
        )
        if not data.get('ok'):
            code = SHEET_ERRORS.get(str(data.get('error')))
            if code:
                return fail(404 if code == 'not_found' else 422 if code == 'mismatch' else 409, code)
            raise RuntimeError(f"Sheet webhook rejected the payment claim: {data.get('error')}")
        return jsonify({'ok': True})
    except Exception as err:  # noqa: BLE001
        log.exception('Payment claim could not be saved')
        return fail(503 if isinstance(err, NotConfiguredError) else 502, 'server')


# ---------------- online payment (SSLCommerz) ----------------


def _thanks_query_from_back(back: str) -> dict:
    from urllib.parse import parse_qsl

    return dict(parse_qsl(back[1:], keep_blank_values=True)) if back.startswith('?') else {}


@bp.post('/api/pay/start', strict_slashes=False)
def pay_start():
    """"Pay now" on the thank-you page: starts an SSLCommerz payment for the
    order's advance and sends the customer to SSLCommerz's payment page."""
    form = request.form
    order_id = form.get('orderId', '').upper()
    key = form.get('key', '').lower()
    thanks = _thanks_query_from_back(form.get('back', ''))

    # Where to come back to: the same thank-you page, with a result added.
    def back(state: str):
        return _see_other(f"/thanks/?{urlencode({**thanks, 'paystate': state})}")

    if not sslcommerz_configured():
        return back('off')
    try:
        if not order_id_ok(order_id) or not claim_key_matches(link_secret(), order_id, key):
            return back('bad_link')
    except NotConfiguredError:
        return back('error')

    try:
        reply = post_to_sheet({'action': 'paymentOrder', 'orderId': order_id})
        order = reply.get('order') if reply.get('ok') else None
    except Exception:  # noqa: BLE001
        log.exception('Could not read the order for payment')
        return back('error')
    if not order:
        return back('bad_link')
    if order.get('status') != 'Pre-order':
        return back('cancelled_order' if order.get('status') == 'Cancelled' else 'already_paid')
    try:
        if not float(order.get('advanceDue')) >= MIN_PAYMENT:
            return back('error')
    except (TypeError, ValueError):
        return back('error')

    # The customer comes back to these with a form POST from SSLCommerz. The
    # link details ride along so the thank-you page can be shown again.
    origin = request.host_url.rstrip('/')
    query = urlencode(thanks)
    tran_id = new_tran_id(order_id)
    try:
        page = start_payment(
            order,
            tran_id,
            {
                'success': f'{origin}/api/pay/success?{query}',
                'fail': f'{origin}/api/pay/fail?{query}',
                'cancel': f'{origin}/api/pay/cancel?{query}',
                'ipn': f'{origin}/api/pay/ipn',
            },
        )
        # For the safety net (payments.py), in case both SSLCommerz callbacks get lost.
        try:
            remember_attempt(tran_id, order_id)
        except Exception:  # noqa: BLE001
            log.exception('Could not remember payment attempt')
        return _see_other(page)
    except Exception:  # noqa: BLE001
        log.exception('SSLCommerz start failed %s', order_id)
        return back('error')


def _back_to_thanks(state: str):
    """Sends the customer back to their thank-you page (its details are in the
    callback URL's query string) with a result for the page to show."""
    query = request.args.to_dict()
    query['paystate'] = state
    return _see_other(f'/thanks/?{urlencode(query)}')


@bp.route('/api/pay/success', methods=['POST'], strict_slashes=False)
def pay_success():
    """SSLCommerz sends the customer here (form POST) after a successful payment.
    The payment is checked with SSLCommerz before anything is believed; then the
    customer goes to their tracking page, or back to the thank-you page if the
    Sheet still has to look at it."""
    try:
        result = record_payment(request.form.get('val_id', ''))
        if not result['ok']:
            return _back_to_thanks('failed' if result['reason'] == 'not_paid' else 'check')
        if result['confirmed'] and result['trackingId']:
            from urllib.parse import quote

            return _see_other(f"/track/?t={quote(result['trackingId'], safe='')}&paid=1")
        return _back_to_thanks('check')  # paid, but Shakil has to look at it (amount, risk, status)
    except Exception:  # noqa: BLE001
        log.exception('Payment success callback failed')
        return _back_to_thanks('check')


@bp.get('/api/pay/success', strict_slashes=False)
def pay_success_again():
    """Someone opening the link again later: nothing to verify, show the order page."""
    query = request.query_string.decode()
    return _see_other(f"/thanks/{'?' + query if query else ''}")


@bp.route('/api/pay/fail', methods=['GET', 'POST'], strict_slashes=False)
def pay_fail():
    """The payment failed. Nothing is recorded: the customer can try again from the thank-you page."""
    return _back_to_thanks('failed')


@bp.route('/api/pay/cancel', methods=['GET', 'POST'], strict_slashes=False)
def pay_cancel():
    return _back_to_thanks('cancelled')


@bp.post('/api/pay/ipn', strict_slashes=False)
def pay_ipn():
    """SSLCommerz's server tells us about a payment here (IPN), even when the
    customer closes the browser before coming back. Answers 200 once the
    payment is handled; anything else makes SSLCommerz try again later."""
    form = request.form
    # Failed / cancelled / expired payments need nothing from us.
    if form.get('status') != 'VALID' or not form.get('val_id'):
        return Response('ignored', 200)
    try:
        result = record_payment(form['val_id'])
        if not result['ok'] and result['reason'] == 'sheet':
            return Response('retry later', 503)
        return Response('ok', 200)
    except Exception:  # noqa: BLE001
        log.exception('IPN failed')
        return Response('retry later', 503)

