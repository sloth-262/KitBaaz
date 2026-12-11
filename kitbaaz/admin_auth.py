# Who may open /admin. Two steps: sign in with Google using an allowed email,
# then the admin password. Server-only.
#
# Nothing is stored: each step gives the browser a signed, expiring cookie. The
# signing key includes the password, so changing the password signs everyone out.

import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from urllib.parse import urlencode

import requests
from flask import g, request

from . import settings, store
from .sheet import link_secret

# Google accounts that may sign in. Lower case.
ADMIN_EMAILS = ['kitbaaz@gmail.com']

MINUTE = 60
# google: on the way to Google and back. password: Google done, password not
# yet. session: signed in. (seconds)
LIFETIME = {'google': 10 * MINUTE, 'password': 10 * MINUTE, 'session': 7 * 24 * 60 * MINUTE}


def google_configured() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID() and settings.GOOGLE_CLIENT_SECRET())


def skip_google() -> bool:
    """On the live site both steps are always needed. Local development may skip
    Google, so the admin page can be tried without a Google client."""
    return settings.DEV and not google_configured()


def admin_configured() -> bool:
    return bool(settings.ADMIN_PASSWORD()) and (google_configured() or skip_google())


# ---------------- signed cookies ----------------


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


def _from_b64url(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))


def _cookie_key() -> bytes:
    password = settings.ADMIN_PASSWORD()
    if not password:
        raise RuntimeError('ADMIN_PASSWORD is not set')
    return f'kitbaaz-admin|{link_secret()}|{password}'.encode()


def _cookie_name(kind: str) -> str:
    return f"{'' if settings.DEV else '__Host-'}kb-admin-{kind}"


def _cookie_options() -> dict:
    return {'path': '/', 'httponly': True, 'secure': not settings.DEV, 'samesite': 'Lax'}


def set_cookie(kind: str, claims: dict) -> None:
    """Sets the cookie on this request's response (see apply_cookies)."""
    exp = int(time.time()) + LIFETIME[kind]
    body = _b64url(json.dumps({**claims, 'kind': kind, 'exp': exp}, separators=(',', ':')).encode())
    sig = hmac.new(_cookie_key(), body.encode(), hashlib.sha256).digest()
    g.setdefault('cookies_out', []).append((_cookie_name(kind), f'{body}.{_b64url(sig)}', LIFETIME[kind]))


def clear_cookie(kind: str) -> None:
    g.setdefault('cookies_out', []).append((_cookie_name(kind), '', 0))


def apply_cookies(response):
    for name, value, max_age in g.pop('cookies_out', []):
        if max_age:
            response.set_cookie(name, value, max_age=max_age, **_cookie_options())
        else:
            response.delete_cookie(name, **_cookie_options())
    return response


def read_cookie(kind: str) -> dict | None:
    parts = (request.cookies.get(_cookie_name(kind)) or '').split('.')
    if len(parts) != 2 or not all(parts) or not settings.ADMIN_PASSWORD():
        return None
    body, sig = parts
    try:
        expected = hmac.new(_cookie_key(), body.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(_from_b64url(sig), expected):
            return None
        claims = json.loads(_from_b64url(body))
    except (ValueError, TypeError):
        return None
    if not isinstance(claims, dict):
        return None
    return claims if claims.get('kind') == kind and claims.get('exp', 0) > time.time() else None


def current_admin() -> dict | None:
    """The signed-in admin, or None. Checks the list again, so removing an email
    from ADMIN_EMAILS signs that person out."""
    if not admin_configured():
        return None
    session = read_cookie('session')
    email = session.get('email') if session else None
    return {'email': email} if email and email in ADMIN_EMAILS else None


def safe_next(raw) -> str:
    """Where to go after signing in: only pages inside /admin."""
    return raw if raw and re.fullmatch(r'/admin/[\w\-/]*(\?[\w\-=&%]*)?', raw, re.ASCII) else '/admin/'


# ---------------- step 1: Google ----------------


def _random_text() -> str:
    return _b64url(secrets.token_bytes(32))


def _redirect_uri() -> str:
    return f"{request.host_url.rstrip('/')}/admin/auth/callback"


def google_sign_in_url(next_page: str) -> str:
    state, nonce, verifier = _random_text(), _random_text(), _random_text()
    set_cookie('google', {'state': state, 'nonce': nonce, 'verifier': verifier, 'next': next_page})
    challenge = _b64url(hashlib.sha256(verifier.encode()).digest())
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode(
        {
            'client_id': settings.GOOGLE_CLIENT_ID(),
            'redirect_uri': _redirect_uri(),
            'response_type': 'code',
            'scope': 'openid email',
            'state': state,
            'nonce': nonce,
            'code_challenge': challenge,
            'code_challenge_method': 'S256',
            'prompt': 'select_account',
        }
    )


def google_email(started: dict) -> str | None:
    """Google sent the browser back with a code. Returns the verified email, or None."""
    code = request.args.get('code')
    if not code or not started.get('state') or request.args.get('state') != started['state']:
        return None
    res = requests.post(
        'https://oauth2.googleapis.com/token',
        data={
            'code': code,
            'client_id': settings.GOOGLE_CLIENT_ID(),
            'client_secret': settings.GOOGLE_CLIENT_SECRET(),
            'redirect_uri': _redirect_uri(),
            'grant_type': 'authorization_code',
            'code_verifier': started.get('verifier') or '',
        },
        timeout=10,
    )
    if not res.ok:
        raise RuntimeError(f'Google token endpoint: HTTP {res.status_code} {res.text[:200]}')
    id_token = res.json().get('id_token') or ''
    # Straight from Google over HTTPS, so the token's signature needs no extra
    # check (OpenID Connect Core 3.1.3.7); its contents do.
    t = json.loads(_from_b64url(id_token.split('.')[1] if '.' in id_token else ''))
    valid = (
        t.get('iss') in ('https://accounts.google.com', 'accounts.google.com')
        and t.get('aud') == settings.GOOGLE_CLIENT_ID()
        and t.get('exp', 0) > time.time()
        and t.get('nonce') == started.get('nonce')
        and t.get('email_verified') is True
    )
    return str(t.get('email')).lower() if valid else None


# ---------------- step 2: password ----------------

TRIES_KEY = 'admin-tries'
MAX_TRIES = 5
LOCK_SECONDS = 15 * MINUTE


def check_password(typed: str) -> str:
    """'ok', 'wrong' or 'locked'. After MAX_TRIES wrong passwords, every password
    is refused for 15 minutes."""
    try:
        tries = int(store.get(TRIES_KEY) or 0)
    except ValueError:
        tries = 0
    if tries >= MAX_TRIES:
        return 'locked'
    password = settings.ADMIN_PASSWORD()
    # compare_digest takes the same time wherever the first difference is.
    if password and hmac.compare_digest(typed.encode(), password.encode()):
        if tries:
            store.delete(TRIES_KEY)
        return 'ok'
    store.put(TRIES_KEY, str(tries + 1), ttl=LOCK_SECONDS)
    return 'locked' if tries + 1 >= MAX_TRIES else 'wrong'
