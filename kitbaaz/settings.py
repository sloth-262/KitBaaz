# Settings and secrets, read from the environment (and from .env, see
# .env.example). Nothing here needs a Flask request, so background threads
# (site data refresh, payment safety net) can use it too.

import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DB_PATH: str = os.path.join(ROOT, 'instance', 'kitbaaz.db')
# True while developing on your own computer (flask run --debug): test prices,
# a pretend Sheet when none is set up, password-only admin sign-in.
DEV: bool = False


def configure(config) -> None:
    global DB_PATH, DEV
    DB_PATH = config['DATABASE']
    DEV = bool(config['DEV'])


def env(name: str) -> str | None:
    """A secret or setting, or None when it is not set or empty."""
    value = os.environ.get(name, '').strip()
    return value or None


# Google Apps Script web app that writes orders into the Sheet.
def ORDER_WEBHOOK_URL():
    return env('ORDER_WEBHOOK_URL')


def ORDER_WEBHOOK_SECRET():
    return env('ORDER_WEBHOOK_SECRET')


# Cloudflare Turnstile spam check. Leave both unset to switch it off.
def TURNSTILE_SECRET_KEY():
    return env('TURNSTILE_SECRET_KEY')


def PUBLIC_TURNSTILE_SITE_KEY():
    return env('PUBLIC_TURNSTILE_SITE_KEY')


# SSLCommerz online payment. Leave unset to switch it off.
def SSLCOMMERZ_STORE_ID():
    return env('SSLCOMMERZ_STORE_ID')


def SSLCOMMERZ_STORE_PASSWORD():
    return env('SSLCOMMERZ_STORE_PASSWORD')


# "true" while using a sandbox store from developer.sslcommerz.com.
def SSLCOMMERZ_SANDBOX():
    return env('SSLCOMMERZ_SANDBOX')


# Admin page (/admin): Google sign-in, then this password. Without all three it stays closed.
def GOOGLE_CLIENT_ID():
    return env('GOOGLE_CLIENT_ID')


def GOOGLE_CLIENT_SECRET():
    return env('GOOGLE_CLIENT_SECRET')


def ADMIN_PASSWORD():
    return env('ADMIN_PASSWORD')
