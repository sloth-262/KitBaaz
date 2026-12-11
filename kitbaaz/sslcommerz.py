# SSLCommerz online payment (bKash, Nagad, Rocket, cards, internet banking).
# Server-only.
#
# 1. /api/pay/start asks SSLCommerz for a payment page for the order's advance
#    (the amount comes from the Sheet, never from the browser) and sends the
#    customer there.
# 2. SSLCommerz sends the customer back to /api/pay/success|fail|cancel, and
#    separately calls /api/pay/ipn from its server.
# 3. Success and IPN both look the payment up with SSLCommerz's validation API
#    using the store password, so a forged callback cannot confirm an order.
#    Only then is the Sheet told (action onlinePaid), which confirms the order.

import re
import secrets

import requests

from . import settings
from .site import SITE

# SSLCommerz takes payments from ৳10 to ৳5,00,000.
MIN_PAYMENT = 10


def sslcommerz_configured() -> bool:
    return bool(settings.SSLCOMMERZ_STORE_ID() and settings.SSLCOMMERZ_STORE_PASSWORD())


def _host() -> str:
    return 'https://sandbox.sslcommerz.com' if settings.SSLCOMMERZ_SANDBOX() == 'true' else 'https://securepay.sslcommerz.com'


def new_tran_id(order_id: str) -> str:
    """tran_id = order ID + 4 random characters, a new one for every attempt, so
    a customer can try again after a failed payment."""
    letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
    return f"{order_id}-{''.join(letters[b % 31] for b in secrets.token_bytes(4))}"


def order_id_from_tran_id(tran_id: str) -> str | None:
    m = re.fullmatch(r'(KB-[A-Z0-9-]{4,20})-[A-Z2-9]{4}', tran_id)
    return m.group(1) if m else None


def start_payment(order: dict, tran_id: str, urls: dict) -> str:
    """Starts a payment. Returns the SSLCommerz page to send the customer to.
    order: id, advanceDue, customer, phone, address, kit, quantity."""
    district = order['address'].split(',')[-1].strip() or 'Dhaka'
    form = {
        'store_id': settings.SSLCOMMERZ_STORE_ID(),
        'store_passwd': settings.SSLCOMMERZ_STORE_PASSWORD(),
        'total_amount': f"{float(order['advanceDue']):.2f}",
        'currency': 'BDT',
        'tran_id': tran_id,
        'success_url': urls['success'],
        'fail_url': urls['fail'],
        'cancel_url': urls['cancel'],
        'ipn_url': urls['ipn'],
        # The order form does not ask for an email, but SSLCommerz requires one,
        # so the shop's own email (site.py) is sent: SSLCommerz's receipt then
        # goes to the shop. example.com (reserved, never delivered) until it is set.
        'cus_name': order['customer'][:50],
        'cus_email': SITE['email'] or 'no-reply@example.com',
        'cus_add1': order['address'][:50],
        'cus_city': district[:50],
        'cus_postcode': '1000',
        'cus_country': 'Bangladesh',
        'cus_phone': order['phone'],
        'shipping_method': 'NO',
        'num_of_item': str(order['quantity']),
        'product_name': order['kit'][:100],
        'product_category': 'STEM kit',
        'product_profile': 'physical-goods',
        'emi_option': '0',
        'value_a': order['id'],
    }
    res = requests.post(f'{_host()}/gwprocess/v4/api.php', data=form, timeout=20)
    try:
        data = res.json()
    except ValueError:
        data = None
    if not isinstance(data, dict) or data.get('status') != 'SUCCESS' or not data.get('GatewayPageURL'):
        reason = (data or {}).get('failedreason') if isinstance(data, dict) else None
        raise RuntimeError(f"SSLCommerz did not start the payment: {reason or f'HTTP {res.status_code}'}")
    return data['GatewayPageURL']


def verify_payment(val_id: str) -> dict | None:
    """Asks SSLCommerz whether val_id is a real, completed payment to this store.
    Returns None when it is not (failed, cancelled, unknown, or not in Taka).
    The payment: orderId, tranId, valId, amount, bankTranId, cardType, risky."""
    if not sslcommerz_configured() or not re.fullmatch(r'[A-Za-z0-9_-]{6,80}', val_id or ''):
        return None
    res = requests.get(
        f'{_host()}/validator/api/validationserverAPI.php',
        params={
            'val_id': val_id,
            'store_id': settings.SSLCOMMERZ_STORE_ID(),
            'store_passwd': settings.SSLCOMMERZ_STORE_PASSWORD(),
            'v': '1',
            'format': 'json',
        },
        timeout=20,
    )
    if not res.ok:
        raise RuntimeError(f'SSLCommerz validation HTTP {res.status_code}')
    v = res.json()
    # VALID = first check, VALIDATED = already checked before (IPN + browser both ask).
    if v.get('status') not in ('VALID', 'VALIDATED'):
        return None
    tran_id = str(v.get('tran_id') or '')
    order_id = order_id_from_tran_id(tran_id)
    if not order_id:
        return None
    # We always charge in Taka: amount is then the Taka paid (before SSLCommerz's fee).
    if v.get('currency') != 'BDT':
        return None
    try:
        amount = float(v.get('amount'))
    except (TypeError, ValueError):
        return None
    if not amount > 0:
        return None
    return {
        'orderId': order_id,
        'tranId': tran_id,
        'valId': val_id,
        'amount': int(amount) if amount.is_integer() else amount,
        'bankTranId': str(v.get('bank_tran_id') or ''),
        'cardType': str(v.get('card_type') or ''),
        'risky': v.get('risk_level') == '1',
    }


def find_payments(tran_id: str) -> list[dict]:
    """Asks SSLCommerz for every payment made with this tran_id (the safety net,
    payments.py). Statuses include VALID, VALIDATED, PENDING, FAILED,
    CANCELLED. An unknown tran_id gives an empty list."""
    if not sslcommerz_configured():
        return []
    res = requests.get(
        f'{_host()}/validator/api/merchantTransIDvalidationAPI.php',
        params={
            'tran_id': tran_id,
            'store_id': settings.SSLCOMMERZ_STORE_ID(),
            'store_passwd': settings.SSLCOMMERZ_STORE_PASSWORD(),
            'format': 'json',
        },
        timeout=20,
    )
    if not res.ok:
        raise RuntimeError(f'SSLCommerz transaction query HTTP {res.status_code}')
    data = res.json()
    if data.get('APIConnect') != 'DONE':
        raise RuntimeError(f"SSLCommerz transaction query: {data.get('APIConnect') or 'no answer'}")
    elements = data.get('element') if isinstance(data.get('element'), list) else []
    return [
        {'valId': str(e['val_id']), 'status': str(e.get('status') or '').upper()}
        for e in elements
        if isinstance(e, dict) and e.get('val_id')
    ]
