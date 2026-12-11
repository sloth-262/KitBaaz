# Talks to the Google Sheet's Apps Script web app, and signs the links that
# let a customer add payment details to their own order. Server-only.

import hashlib
import hmac
import json

import requests

from . import settings


class NotConfiguredError(Exception):
    pass


def link_secret() -> str:
    """The secret that signs thank-you page links. Locally, without a Sheet, a
    fixed dev value is used so the whole flow can still be tried."""
    secret = settings.ORDER_WEBHOOK_SECRET()
    if secret:
        return secret
    if settings.DEV:
        return 'dev-only-secret'
    raise NotConfiguredError('ORDER_WEBHOOK_SECRET is not set')


def sheet_configured() -> bool:
    return bool(settings.ORDER_WEBHOOK_URL())


def post_to_sheet(body: dict, timeout: float = 20) -> dict:
    """Sends {secret, ...body} to the web app and returns its JSON reply.
    Raises if the web app is not set up, unreachable, or answers with an error."""
    url = settings.ORDER_WEBHOOK_URL()
    if not url:
        raise NotConfiguredError('ORDER_WEBHOOK_URL is not set')
    res = requests.post(
        url,
        # text/plain keeps Apps Script happy; the body is still JSON.
        data=json.dumps({'secret': settings.ORDER_WEBHOOK_SECRET() or '', **body}, ensure_ascii=False).encode('utf-8'),
        headers={'content-type': 'text/plain;charset=utf-8'},
        allow_redirects=True,  # Apps Script answers through a redirect
        timeout=timeout,
    )
    try:
        data = res.json()
    except ValueError:
        raise RuntimeError(f'Sheet webhook returned non-JSON (HTTP {res.status_code}): {res.text[:200]}') from None
    if not isinstance(data, dict):
        raise RuntimeError(f'Sheet webhook returned {type(data).__name__}')
    if not res.ok:
        raise RuntimeError(f"Sheet webhook HTTP {res.status_code}: {data.get('error') or ''}")
    return data


# ---------------- claim keys ----------------
#
# A short code tied to one order ID, put in the thank-you page link.
# /api/payment only accepts a TrxID for an order when the code matches, so
# nobody can attach TrxIDs to other people's orders by guessing order IDs.


def claim_key(secret: str, order_id: str) -> str:
    return hmac.new(secret.encode(), f'claim:{order_id}'.encode(), hashlib.sha256).digest()[:6].hex()


def claim_key_matches(secret: str, order_id: str, key: str) -> bool:
    return hmac.compare_digest(key.encode(), claim_key(secret, order_id).encode())
