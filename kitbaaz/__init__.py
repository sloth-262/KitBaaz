# KitBaaz: the Flask app.
#
#   flask --app kitbaaz migrate        make or update the database (run once, and after new migrations/ files)
#   flask --app kitbaaz run --debug    the site on your own computer, at http://127.0.0.1:5000
#
# See README.md.

import hashlib
import json
import logging
import os

from dotenv import load_dotenv
from flask import Flask, Response, g, redirect, render_template, request
from werkzeug.middleware.proxy_fix import ProxyFix

from . import settings

# Form posts from other websites are refused (CSRF), except the payment
# gateway's callbacks. They are safe without the check: they trust nothing in
# the request and ask SSLCommerz to confirm each payment (kitbaaz/sslcommerz.py).
GATEWAY_CALLBACKS = ['/api/pay/success', '/api/pay/fail', '/api/pay/cancel', '/api/pay/ipn']
FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain']
# The only admin routes that open without being signed in.
SIGN_IN_ENDPOINTS = {'admin.login', 'admin.auth_google', 'admin.auth_callback', 'admin.auth_password'}


def create_app(test_config: dict | None = None) -> Flask:
    load_dotenv(os.path.join(settings.ROOT, '.env'))
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s: %(message)s')

    app = Flask(__name__, static_folder='static', static_url_path='')
    app.config.update(
        DATABASE=os.environ.get('DATABASE_PATH') or os.path.join(settings.ROOT, 'instance', 'kitbaaz.db'),
        DEV=os.environ.get('FLASK_DEBUG', '').lower() in ('1', 'true') or os.environ.get('KITBAAZ_DEV') == '1',
        # Kit photos: up to 8 photos, two sizes each, 1.5 MB at most per file.
        MAX_CONTENT_LENGTH=30 * 1024 * 1024,
        PAYMENT_SAFETY_NET=os.environ.get('PAYMENT_SAFETY_NET', 'on') != 'off',
    )
    if test_config:
        app.config.update(test_config)
    settings.configure(app.config)

    # Behind a web server or host that forwards requests (most hosts), so the
    # site sees https and the real address of the visitor. TRUST_PROXY=0 if not.
    if os.environ.get('TRUST_PROXY', '1') != '0':
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    from . import db

    app.teardown_appcontext(db.close)

    from .views_admin import bp as admin_bp
    from .views_api import bp as api_bp
    from .views_public import bp as public_bp

    app.register_blueprint(public_bp)
    app.register_blueprint(api_bp)
    app.register_blueprint(admin_bp)

    _add_template_helpers(app)
    _add_checks(app)
    _add_commands(app)

    @app.get('/healthz')
    def health():
        """For the host's health check: the database answers. Never asks the Sheet."""
        from .db import db

        db().execute('SELECT 1').fetchone()
        return Response('ok', mimetype='text/plain', headers={'cache-control': 'no-store'})

    @app.errorhandler(404)
    def not_found(_err):
        return render_template('404.html'), 404

    if app.config['PAYMENT_SAFETY_NET'] and not app.config.get('TESTING'):
        # With the debug reloader, only in the process that serves the site.
        if not app.debug or os.environ.get('WERKZEUG_RUN_MAIN') == 'true':
            from .payments import start_safety_net

            start_safety_net()

    return app


def _add_checks(app: Flask) -> None:
    from .admin_auth import apply_cookies, current_admin

    def is_cross_site_form() -> bool:
        if request.method in ('GET', 'HEAD', 'OPTIONS'):
            return False
        content_type = (request.headers.get('content-type') or '').lower()
        if content_type and not any(t in content_type for t in FORM_TYPES):
            return False
        site = request.headers.get('sec-fetch-site')
        if site in ('same-origin', 'none'):
            return False
        if site:
            return True
        origin = request.headers.get('origin')
        return bool(origin) and origin != _origin()

    @app.before_request
    def checks():
        path = request.path.rstrip('/')
        if path not in GATEWAY_CALLBACKS and is_cross_site_form():
            return Response(f'Cross-site {request.method} form submissions are forbidden', 403)

        # The matched route, not the typed address, so odd spellings of the address
        # cannot get around the check.
        if request.blueprint != 'admin':
            return None
        reads = request.method in ('GET', 'HEAD')
        if not reads and request.headers.get('origin') != _origin():
            return Response('Forbidden', 403)
        if request.endpoint not in SIGN_IN_ENDPOINTS:
            admin = current_admin()
            if not admin:
                back = ''
                if reads:
                    from urllib.parse import quote

                    full = request.full_path.rstrip('?')
                    back = f"?next={quote(full, safe='')}"
                return redirect(f'/admin/login/{back}', 303)
            g.admin = admin
        return None

    @app.after_request
    def finish(response):
        apply_cookies(response)
        if request.blueprint == 'admin':
            # Admin pages: never stored, never in Google, never inside another site's frame.
            response.headers['cache-control'] = 'private, no-store'
            response.headers['x-robots-tag'] = 'noindex, nofollow'
            response.headers['x-frame-options'] = 'DENY'
            response.headers['content-security-policy'] = "frame-ancestors 'none'"
            response.headers['referrer-policy'] = 'same-origin'
        return response


def _origin() -> str:
    return request.host_url.rstrip('/')


def _add_template_helpers(app: Flask) -> None:
    from . import bn
    from .catalog import TEST_PRICE, with_price
    from .site import POLICY, POLICY_PAGES, SITE, policy_date_bn

    hashes: dict[str, str] = {}

    def asset(path: str) -> str:
        """A file in static/, with a fingerprint so browsers may keep it for a year."""
        if path not in hashes or app.debug:
            try:
                with open(os.path.join(app.static_folder, path), 'rb') as f:
                    hashes[path] = hashlib.sha256(f.read()).hexdigest()[:10]
            except OSError:
                hashes[path] = '0'
        return f'/{path}?v={hashes[path]}'

    def footer_no_photos() -> bool:
        """Once real photos are in, the kits without one still say so on their own picture."""
        from .site_data import get_kits

        return all(not k['photo'] for k in get_kits())

    app.jinja_env.globals.update(
        SITE=SITE,
        POLICY=POLICY,
        POLICY_PAGES=POLICY_PAGES,
        asset=asset,
        footer_no_photos=footer_no_photos,
        with_price=with_price,
        TEST_PRICE=TEST_PRICE,
        policy_date=policy_date_bn,
        current_year=lambda: __import__('datetime').date.today().year,
    )
    app.jinja_env.filters.update(
        bn=bn.to_bn_digits,
        tk=bn.format_tk,
        tojson_attr=lambda v: json.dumps(v, ensure_ascii=False),
    )

    original = app.get_send_file_max_age

    def max_age(filename):
        # Fingerprinted files never change (see asset above); others are checked daily.
        return 31536000 if request.args.get('v') else original(filename) or 86400

    app.get_send_file_max_age = max_age


def _add_commands(app: Flask) -> None:
    import click

    @app.cli.command('migrate')
    def migrate_command():
        """Make or update the database from migrations/."""
        from .db import migrate

        ran = migrate(log=click.echo)
        click.echo(f'Database is up to date ({ran} new).')

    @app.cli.command('sweep-payments')
    def sweep_command():
        """Look for online payments that never reached the Sheet (also runs every 15 minutes by itself)."""
        from .payments import run_safety_net

        click.echo(json.dumps(run_safety_net()))

    @app.cli.command('fetch-photos')
    @click.argument('site', default='https://kitbaaz.kitbaaz.workers.dev')
    def fetch_photos_command(site):
        """Copy the photos the kits use, and this database does not have yet, from another
        copy of the site (by default the old Cloudflare one)."""
        import requests

        from .db import db
        from .kits import read_kits

        ids = {p for k in read_kits() for p in ([k['photo']] if k['photo'] else []) + k['morePhotos']}
        have = {row[0] for row in db().execute('SELECT file FROM photos WHERE expires_at IS NULL')}
        wanted = sorted(f for i in ids for f in (f'{i}.jpg', f'{i}-s.jpg') if f not in have)
        click.echo(f'{len(ids)} photos in use, {len(wanted)} files to fetch from {site}')
        failed = 0
        for file in wanted:
            res = requests.get(f"{site.rstrip('/')}/photos/{file}", timeout=30)
            if res.status_code != 200 or res.content[:3] != b'\xff\xd8\xff':
                click.echo(f'  not found: {file} (HTTP {res.status_code})')
                failed += 1
                continue
            db().execute(
                'INSERT INTO photos (file, data) VALUES (?, ?) ON CONFLICT (file) DO UPDATE SET data = excluded.data, expires_at = NULL',
                (file, res.content),
            )
        click.echo(f'Done: {len(wanted) - failed} fetched, {failed} missing.')

    @app.cli.command('import-photos')
    @click.argument('kv_json', type=click.Path(exists=True, dir_okay=False))
    def import_photos_command(kv_json):
        """Load kit photos exported from Cloudflare KV ([{"key": ..., "value": base64}, ...])."""
        import base64

        from .db import db
        from .photos import PHOTO_FILE

        with open(kv_json, encoding='utf-8') as f:
            items = json.load(f)
        count = 0
        for item in items:
            if PHOTO_FILE.fullmatch(item.get('key', '')):
                db().execute(
                    'INSERT INTO photos (file, data) VALUES (?, ?) ON CONFLICT (file) DO UPDATE SET data = excluded.data, expires_at = NULL',
                    (item['key'], base64.b64decode(item['value'])),
                )
                count += 1
        click.echo(f'{count} photo files loaded.')
