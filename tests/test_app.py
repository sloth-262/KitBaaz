"""Tests for the Flask site. Run with: python -m pytest

They use a fresh database in a temporary folder and never talk to a Sheet:
ORDER_WEBHOOK_URL is empty, so orders get a KB-DEV-XXXX ID like in local development."""

import io
import os
import re

import pytest

ENV = {
    'ORDER_WEBHOOK_URL': '',
    'ORDER_WEBHOOK_SECRET': '',
    'TURNSTILE_SECRET_KEY': '',
    'PUBLIC_TURNSTILE_SITE_KEY': '',
    'SSLCOMMERZ_STORE_ID': '',
    'SSLCOMMERZ_STORE_PASSWORD': '',
    'GOOGLE_CLIENT_ID': '',
    'GOOGLE_CLIENT_SECRET': '',
    'ADMIN_PASSWORD': 'test-password',
    'PAYMENT_SAFETY_NET': 'off',
    'KITBAAZ_DEV': '1',
}


@pytest.fixture()
def app(tmp_path, monkeypatch):
    for key, value in ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv('DATABASE_PATH', str(tmp_path / 'test.db'))

    from kitbaaz import create_app, site_data, store
    from kitbaaz.db import migrate

    app = create_app({'TESTING': True})
    migrate(log=lambda _msg: None)
    site_data.reset_for_tests()
    # Background refreshes would race the test's own database; run them at once.
    monkeypatch.setattr(site_data, '_in_background', lambda fn: fn())
    yield app
    with app.app_context():
        store.clean_up()


@pytest.fixture()
def client(app):
    return app.test_client()


def sign_in(client):
    r = client.post('/admin/auth/password', data={'password': 'test-password', 'next': '/admin/kits/'}, headers={'origin': 'http://localhost'})
    assert r.status_code == 303 and r.headers['location'] == '/admin/kits/'


def jpeg(size=2000) -> bytes:
    return b'\xff\xd8\xff\xe0' + os.urandom(size)


# ---------------- numbers, dates, rules ----------------


def test_bangla_numbers_and_money():
    from kitbaaz.bn import format_tk, indian_grouping, to_bn_digits

    assert to_bn_digits(2026) == '২০২৬'
    assert indian_grouping(1234567) == '12,34,567'
    assert format_tk(4500) == '৳ ৪,৫০০'
    assert format_tk(2250.5) == '৳ ২,২৫১'  # halves go up, like Math.round


def test_bangla_dates_match_the_browser():
    from kitbaaz.bn import date_long, date_short, date_time_short, date_with_year

    # 2026-12-08 03:05 UTC is 09:05 in Dhaka.
    assert date_long('2026-12-08T03:05:00.000Z') == '৮ ডিসেম্বর'
    assert date_short('2026-12-08T03:05:00.000Z') == '৮ ডিসে'
    assert date_time_short('2026-12-08T03:05:00.000Z') == '৮ ডিসে, ৯:০৫ AM'
    assert date_time_short('2026-12-08T18:00:00Z') == '৯ ডিসে, ১২:০০ AM'
    assert date_with_year('2026-12-08T12:00:00+06:00') == '৮ ডিসেম্বর, ২০২৬'
    assert date_long('not a date') == ''


def test_phone_numbers():
    from kitbaaz.order import normalize_phone

    assert normalize_phone('+880 1712-345678') == '01712345678'
    assert normalize_phone('০১৭১২৩৪৫৬৭৮') == '01712345678'
    assert normalize_phone('01212345678') is None
    assert normalize_phone('٠١٧١٢٣٤٥٦٧٨') is None  # only English and Bangla digits


def test_order_rules():
    from kitbaaz.order import order_totals, validate_order

    data, errors = validate_order(
        {'name': 'রহিম', 'phone': '01712345678', 'district': 'ঢাকা', 'address': 'বাসা ১২, রোড ৫, ধানমন্ডি', 'kit': 'qe001', 'quantity': '২', 'payment': 'bkash'},
        ['qe001'],
    )
    assert errors == {}
    assert data['quantity'] == 2
    _, errors = validate_order({'quantity': '1.5', 'payment': 'cash', 'kit': 'x'}, ['qe001'])
    assert set(errors) == {'name', 'phone', 'district', 'address', 'kit', 'quantity', 'payment'}
    assert order_totals(4500, 3, 50) == {'total': 13500, 'advance': 6750, 'balance': 6750}
    assert order_totals(4501, 1, 50)['advance'] == 2251


def test_payment_claims():
    from kitbaaz.order import validate_payment_claim

    claim, errors = validate_payment_claim({'method': 'bkash', 'trxId': '9k3l 2m1n0p', 'paidFrom': '01712345678', 'orderId': 'kb-1', 'key': 'AB'})
    assert errors == {} and claim['trxId'] == '9K3L2M1N0P' and claim['orderId'] == 'KB-1' and claim['key'] == 'ab'
    _, errors = validate_payment_claim({'method': 'rocket', 'trxId': 'ABC123', 'paidFrom': '017123456789'})
    assert errors == {}
    _, errors = validate_payment_claim({'method': 'bank', 'trxId': 'FT-2026/001', 'paidFrom': '=HYPERLINK()'})
    assert set(errors) == {'paidFrom'}


def test_claim_keys():
    from kitbaaz.sheet import claim_key, claim_key_matches

    key = claim_key('secret', 'KB-261212-001')
    assert re.fullmatch(r'[0-9a-f]{12}', key)
    assert claim_key_matches('secret', 'KB-261212-001', key)
    assert not claim_key_matches('secret', 'KB-261212-002', key)


def test_bangla_qr_checksum():
    from kitbaaz.bangla_qr import crc16, parse_bangla_qr

    assert crc16('123456789') == '29B1'  # CRC-16/CCITT-FALSE check value
    body = '000201010211' '26310013bd.gov.bb.bqr01101234567890' '52045999530305058' '02BD' '5912KITBAAZ SHOP' '6005DHAKA' '62060702T1' '6304'
    qr, problem = parse_bangla_qr(body + crc16(body))
    assert problem is None and qr['merchantName'] == 'KITBAAZ SHOP'
    assert parse_bangla_qr(body + '0000')[1] == 'bad_checksum'


def test_shop_settings_from_the_sheet_fall_back_safely():
    from kitbaaz.site import SITE
    from kitbaaz.site_data import _parse_shop

    shop = _parse_shop({'whatsapp': '01712345678', 'phone': 'abc', 'advancePercent': 95, 'daysMin': 12, 'daysMax': 10, 'preorderOpen': False})
    assert shop['whatsapp'] == '8801712345678'
    assert shop['phone'] is None
    assert shop['advancePercent'] == SITE['defaults']['advancePercent']
    assert shop['deliveryDays'] == SITE['defaults']['deliveryDays']
    assert shop['preorderOpen'] is False
    assert shop['email'] == SITE['defaults']['email']  # no row in the Sheet yet


# ---------------- public pages ----------------


def test_public_pages(client):
    for url in ['/', '/kits/qe001/', '/order/', '/thanks/', '/track/', '/about/', '/terms/', '/refund/', '/privacy/']:
        r = client.get(url)
        assert r.status_code == 200, url
        assert 'KitBaaz' in r.get_data(as_text=True)
    assert client.get('/kits/nope/').status_code == 404
    assert client.get('/track').status_code == 308  # to /track/


def test_home_lists_the_kits(client):
    html = client.get('/').get_data(as_text=True)
    assert 'মোট ৪৩টি কিট' in html
    assert '/kits/qe001/' in html
    assert 'পরীক্ষামূলক দাম' in html  # QE001's test price, in development


def test_track_demo_order(client):
    html = client.get('/track/?t=demq-2pxk').get_data(as_text=True)
    assert 'KB-DEV-0001' in html and 'কাস্টমসে' in html
    html = client.get('/track/?t=nope').get_data(as_text=True)
    assert 'ট্র্যাকিং আইডিটি ঠিক নেই' in html


def test_order_without_javascript(client):
    form = {'name': 'রহিম', 'phone': '01712345678', 'district': 'ঢাকা', 'address': 'বাসা ১২, রোড ৫, ধানমন্ডি', 'kit': 'qe001', 'quantity': '1', 'payment': 'bkash', 'website': ''}
    r = client.post('/api/order', data=form)
    assert r.status_code == 303
    location = r.headers['location']
    assert location.startswith('/thanks/?id=KB-DEV-')
    assert 'total=4500' in location and 'advance=2250' in location and 'pay=bkash' in location

    r = client.post('/api/order', data={**form, 'phone': '123'})
    assert r.status_code == 303 and r.headers['location'] == '/order/?error=invalid&kit=qe001'


def test_order_with_javascript(client):
    form = {'name': 'R', 'phone': '1', 'district': '', 'address': '', 'kit': 'qe001', 'quantity': '9', 'payment': 'bkash'}
    r = client.post('/api/order', data=form, headers={'accept': 'application/json'})
    assert r.status_code == 422
    body = r.get_json()
    assert body['error'] == 'invalid' and set(body['fieldErrors']) == {'name', 'phone', 'district', 'address', 'quantity'}

    r = client.post('/api/order', data={'website': 'spam'}, headers={'accept': 'application/json'})
    assert r.status_code == 400 and r.get_json()['error'] == 'spam'


def test_payment_claim_needs_the_signed_link(client):
    from kitbaaz.sheet import claim_key

    form = {'method': 'bkash', 'trxId': '9K3L2M1N0P', 'paidFrom': '01712345678', 'orderId': 'KB-DEV-AB12'}
    r = client.post('/api/payment', data={**form, 'key': '000000000000'})
    assert r.status_code == 403 and r.get_json()['error'] == 'bad_link'
    r = client.post('/api/payment', data={**form, 'key': claim_key('dev-only-secret', 'KB-DEV-AB12')})
    assert r.status_code == 200 and r.get_json() == {'ok': True}


def test_cross_site_forms_are_refused(client):
    r = client.post('/api/order', data={'name': 'x'}, headers={'sec-fetch-site': 'cross-site'})
    assert r.status_code == 403
    r = client.post('/api/order', data={'name': 'x'}, headers={'origin': 'https://evil.example'})
    assert r.status_code == 403
    # The payment gateway's callbacks are the exception.
    r = client.post('/api/pay/fail?id=KB-1', data={}, headers={'sec-fetch-site': 'cross-site'})
    assert r.status_code == 303 and r.headers['location'] == '/thanks/?id=KB-1&paystate=failed'


def test_photos(client):
    assert client.get('/photos/../secret').status_code == 404
    assert client.get('/photos/0123456789abcdef0123456789abcdef.jpg').status_code == 404


# ---------------- admin ----------------


def test_admin_needs_sign_in(client):
    r = client.get('/admin/orders/?q=x')
    assert r.status_code == 303 and r.headers['location'] == '/admin/login/?next=%2Fadmin%2Forders%2F%3Fq%3Dx'
    assert r.headers['cache-control'] == 'private, no-store'
    assert client.get('/admin/login/').status_code == 200


def test_admin_password(client):
    r = client.post('/admin/auth/password', data={'password': 'wrong'}, headers={'origin': 'http://localhost'})
    assert r.headers['location'] == '/admin/login/?e=wrong'
    # A form from elsewhere never reaches the password check.
    assert client.post('/admin/auth/password', data={'password': 'test-password'}).status_code == 403
    sign_in(client)
    r = client.get('/admin/kits/')
    # The kit list loads; the prices need the Sheet, which these tests do not have.
    assert r.status_code == 502
    assert 'স্মার্ট হোম কিট' in r.get_data(as_text=True)


def test_admin_locks_after_five_wrong_passwords(client):
    for _ in range(4):
        client.post('/admin/auth/password', data={'password': 'nope'}, headers={'origin': 'http://localhost'})
    r = client.post('/admin/auth/password', data={'password': 'nope'}, headers={'origin': 'http://localhost'})
    assert r.headers['location'] == '/admin/login/?e=locked'
    r = client.post('/admin/auth/password', data={'password': 'test-password'}, headers={'origin': 'http://localhost'})
    assert r.headers['location'] == '/admin/login/?e=locked'


def test_admin_adds_edits_hides_and_deletes_a_kit(client):
    sign_in(client)
    origin = {'origin': 'http://localhost'}
    form = {
        'code': 'qt100',
        'nameBn': 'পরীক্ষার কিট',
        'name': 'Test Kit',
        'series': 'maker',
        'kind': 'kit',
        'ageMin': '১০',
        'summaryBn': 'এটি শুধু পরীক্ষার জন্য একটি কিট।',
        'learnBn': 'এক\r\nদুই\r\n\r\n',
        'active': 'yes',
        'photo': (io.BytesIO(jpeg()), 'photo.jpg'),
        'photoSmall': (io.BytesIO(jpeg()), 'photo-small.jpg'),
    }
    r = client.post('/admin/kits/new/', data=form, headers=origin, content_type='multipart/form-data')
    assert r.status_code == 303 and r.headers['location'] == '/admin/kits/?added=QT100#p-QT100'

    from kitbaaz.kits import read_kit

    with client.application.app_context():
        kit = read_kit('QT100')
    assert kit['ageMin'] == 10 and kit['learnBn'] == ['এক', 'দুই'] and kit['photo']
    assert client.get(f"/photos/{kit['photo']}.jpg").status_code == 200
    assert 'পরীক্ষার কিট' in client.get('/kits/qt100/').get_data(as_text=True)

    # The same code again is refused.
    r = client.post('/admin/kits/new/', data={**form, 'photo': None, 'photoSmall': None}, headers=origin)
    assert r.status_code == 200 and 'কোডের কিট আগে থেকেই আছে' in r.get_data(as_text=True)

    # Hide it, from a page showing the current version.
    edit = {k: v for k, v in form.items() if k not in ('code', 'photo', 'photoSmall')}
    r = client.post('/admin/kits/QT100/', data={**edit, 'active': 'no', 'version': str(kit['version'])}, headers=origin)
    assert r.status_code == 303
    assert client.get('/kits/qt100/').status_code == 404
    assert 'লুকানো' in client.get('/kits/qt100/?preview').get_data(as_text=True)

    # An old page cannot overwrite the newer change.
    r = client.post('/admin/kits/QT100/', data={**edit, 'version': str(kit['version'])}, headers=origin)
    assert 'বদলে গেছে' in r.get_data(as_text=True)

    with client.application.app_context():
        kit = read_kit('QT100')
    r = client.post('/admin/kits/QT100/', data={'do': 'delete', 'confirm': 'yes', 'version': str(kit['version'])}, headers=origin)
    assert r.status_code == 303 and r.headers['location'] == '/admin/kits/?deleted=QT100'
    with client.application.app_context():
        assert read_kit('QT100') is None


def test_admin_refuses_a_photo_that_is_not_a_jpeg(client):
    sign_in(client)
    r = client.post(
        '/admin/kits/QE001/',
        data={'photo': (io.BytesIO(b'GIF89a' + b'0' * 200), 'a.gif'), 'photoSmall': (io.BytesIO(jpeg()), 'b.jpg'), 'version': '1'},
        headers={'origin': 'http://localhost'},
        content_type='multipart/form-data',
    )
    assert r.status_code == 200
    assert 'ছবিটি নেওয়া যায়নি' in r.get_data(as_text=True)


def test_health_check(client):
    r = client.get('/healthz')
    assert r.status_code == 200 and r.data == b'ok'


def test_live_kits_replace_the_first_ones(app):
    from kitbaaz.kits import read_kits

    with app.app_context():
        kits = read_kits()
    assert len(kits) == 43
    assert all(k['photo'] for k in kits)
