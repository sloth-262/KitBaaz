# The admin page (/admin) for Shakil: orders, kits and prices, settings.
# Everything here needs a signed-in admin (see the checks in __init__.py), except
# the sign-in routes.

import logging
import re
from urllib.parse import urlencode

from flask import Blueprint, g, redirect, render_template, request

from . import admin_auth as auth
from .admin_kits import LIMITS, remove_kit, save_kit, typed_code
from .admin_orders import (
    COURIERS,
    STATUSES,
    TASKS,
    book_courier,
    get_order,
    list_orders,
    load_problem,
    status_label,
    update_order,
)
from .admin_shop import SETTING_GROUPS, load_prices, load_settings, save_prices, save_settings
from .bn import date_short, date_time_short, format_tk, to_bn_digits, to_en_digits
from .catalog import KINDS, SERIES, TEST_PRICE, TEST_PRICE_KIT, series_groups
from .kits import read_kit, read_kits
from .order import order_id_ok
from .photos import MORE_PHOTOS
from .site import SITE
from .track import courier_tracking_url, shipment_tracking_url

log = logging.getLogger(__name__)
bp = Blueprint('admin', __name__, url_prefix='/admin')


def _see_other(location: str):
    return redirect(location, 303)


def _render(template: str, http_status: int = 200, **context):
    return render_template(
        template,
        admin=g.get('admin'),
        status_label=status_label,
        date_short=date_short,
        date_time_short=date_time_short,
        **context,
    ), http_status


# ---------------- signing in ----------------

LOGIN_ERRORS = {
    'expired': 'সময় শেষ হয়ে গেছে। আবার শুরু করুন।',
    'google': 'Google দিয়ে সাইন ইন হয়নি। আবার চেষ্টা করুন।',
    'email': 'এই Google অ্যাকাউন্টের অনুমতি নেই। KitBaaz-এর অ্যাকাউন্ট বেছে নিন।',
    'wrong': 'পাসওয়ার্ড ঠিক নয়।',
    'locked': 'অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।',
}


@bp.get('/login/')
def login():
    next_page = auth.safe_next(request.args.get('next'))
    if auth.current_admin():
        return _see_other(next_page)
    ready = auth.admin_configured()
    step = auth.read_cookie('password') if ready and not auth.skip_google() else None
    return _render(
        'admin/login.html',
        error=LOGIN_ERRORS.get(request.args.get('e', '')),
        code=request.args.get('e', ''),
        ready=ready,
        step=step,
        ask_password=ready and (auth.skip_google() or bool(step)),
        next_page=next_page,
        first_email=auth.ADMIN_EMAILS[0],
    )


@bp.post('/auth/google')
def auth_google():
    """Step 1 of signing in: sends the browser to Google."""
    if not auth.admin_configured() or not auth.google_configured():
        return _see_other('/admin/login/')
    return _see_other(auth.google_sign_in_url(auth.safe_next(request.form.get('next', ''))))


@bp.get('/auth/callback')
def auth_callback():
    """Google sends the browser back here. An allowed email goes on to the password."""
    started = auth.read_cookie('google')
    auth.clear_cookie('google')
    if not auth.admin_configured() or not auth.google_configured() or not started:
        return _see_other('/admin/login/?e=expired')
    email = None
    try:
        email = auth.google_email(started)
    except Exception:  # noqa: BLE001
        log.exception('Google sign-in failed')
    if not email:
        return _see_other('/admin/login/?e=google')
    if email not in auth.ADMIN_EMAILS:
        return _see_other('/admin/login/?e=email')
    auth.set_cookie('password', {'email': email, 'next': started.get('next')})
    return _see_other('/admin/login/')


@bp.post('/auth/password')
def auth_password():
    """Step 2 of signing in: the admin password, only after Google."""
    if not auth.admin_configured():
        return _see_other('/admin/login/')
    if auth.skip_google():
        step = {'email': auth.ADMIN_EMAILS[0], 'next': request.form.get('next', '')}
    else:
        step = auth.read_cookie('password')
    if not step or step.get('email') not in auth.ADMIN_EMAILS:
        return _see_other('/admin/login/?e=expired')

    result = auth.check_password(request.form.get('password', ''))
    if result != 'ok':
        return _see_other(f'/admin/login/?e={result}')

    auth.clear_cookie('password')
    auth.set_cookie('session', {'email': step['email']})
    return _see_other(auth.safe_next(step.get('next')))


@bp.post('/auth/logout')
def auth_logout():
    auth.clear_cookie('session')
    return _see_other('/admin/login/?e=out')


# ---------------- today's work ----------------


@bp.get('/')
def home():
    """What is waiting for Shakil, the same list as the daily email."""
    orders, problem = [], ''
    try:
        orders = list_orders()
    except Exception as err:  # noqa: BLE001
        log.exception('Admin: could not list orders')
        problem = load_problem(err)
    groups = [{**t, 'orders': [o for o in orders if t['id'] in o.get('tasks', [])]} for t in TASKS]
    groups = [grp for grp in groups if grp['orders']]
    fresh = [o for o in orders if o.get('status') == 'Pre-order' and not o.get('tasks')]
    # How many of each kit to buy from ACEBOTT.
    to_buy: dict[str, int] = {}
    for o in orders:
        if 'order' in o.get('tasks', []):
            to_buy[o['kit']] = to_buy.get(o['kit'], 0) + o['quantity']
    return _render('admin/home.html', problem=problem, groups=groups, fresh=fresh, to_buy=to_buy, section='home')


# ---------------- orders ----------------

PER_PAGE = 50


@bp.get('/orders/')
def orders():
    q = request.args.get('q', '').strip()[:80]
    status = request.args.get('status', '')
    everything, problem = [], ''
    try:
        everything = list_orders()
    except Exception as err:  # noqa: BLE001
        log.exception('Admin: could not list orders')
        problem = load_problem(err)

    # Finds names, phone numbers, order IDs, tracking IDs, TrxIDs and kits.
    def plain(s) -> str:
        return re.sub(r'[\s\-]', '', to_en_digits(str(s or '')).lower())

    wanted = plain(q)
    found = [
        o
        for o in everything
        if (not status or o.get('status') == status)
        and (not wanted or any(wanted in plain(o.get(k)) for k in ('customer', 'phone', 'id', 'trackingId', 'trxId', 'kit')))
    ]
    pages = max(1, -(-len(found) // PER_PAGE))
    try:
        page = int(float(request.args.get('page', '1')))
    except ValueError:
        page = 1
    page = min(pages, max(1, page or 1))
    return _render(
        'admin/orders.html',
        q=q,
        status=status,
        statuses=STATUSES,
        problem=problem,
        found=found,
        shown=found[(page - 1) * PER_PAGE : page * PER_PAGE],
        page=page,
        pages=pages,
        page_link=lambda n: '?' + urlencode({'q': q, 'status': status, 'page': str(n)}),
        count=lambda sid: sum(1 for o in everything if o.get('status') == sid),
        section='orders',
    )


# The usual next step for each status: what to fill in, and the button.
NEXT = {
    'Pre-order': {
        'to': 'Advance received', 'title': 'অগ্রিম নিশ্চিত করুন', 'button': 'অগ্রিম পেয়েছি', 'field': 'advancePaid', 'label': 'কত টাকা পেয়েছেন',
        'help': 'আগে আপনার পেমেন্ট অ্যাপ বা ব্যাংকে টাকা এসেছে কিনা মিলিয়ে দেখুন।',
    },
    'Advance received': {
        'to': 'Ordered from supplier', 'title': 'ACEBOTT-এ অর্ডার করুন', 'button': 'অর্ডার করেছি', 'field': 'supplierOrder', 'label': 'ACEBOTT অর্ডার নম্বর',
        'help': 'নম্বরটি দিলে ACEBOTT-এর ইমেইল থেকে শিপিং নম্বর নিজে থেকে বসবে।',
    },
    'Ordered from supplier': {
        'to': 'In transit', 'title': 'ACEBOTT পাঠিয়েছে?', 'button': 'পথে আছে', 'field': 'shipTracking', 'label': 'শিপিং ট্র্যাকিং নম্বর',
        'help': 'নম্বরটি গ্রাহকের ট্র্যাকিং পাতাতেও দেখা যাবে।',
    },
    'In transit': {'to': 'Customs', 'title': 'কাস্টমসে পৌঁছেছে?', 'button': 'কাস্টমসে পৌঁছেছে', 'help': 'দেশে ঢুকলে এখানে চাপুন।'},
    'Out for delivery': {'to': 'Delivered', 'title': 'গ্রাহক পেয়েছেন?', 'button': 'পৌঁছে গেছে', 'help': 'গ্রাহক কিট হাতে পেলে এখানে চাপুন।'},
    'Delivered': {
        'to': 'Review asked', 'title': 'রিভিউ চান', 'button': 'রিভিউয়ের মেসেজ তৈরি করুন', 'help': 'চাপলে নিচে রিভিউ চাওয়ার মেসেজ আসবে, সেটি WhatsApp-এ পাঠান।',
    },
}  # fmt: skip

TEXT_FIELDS = [
    {'f': 'customer', 'label': 'নাম'},
    {'f': 'phone', 'label': 'ফোন', 'type': 'tel'},
    {'f': 'quantity', 'label': 'পরিমাণ', 'numeric': True},
    {'f': 'price', 'label': 'মোট দাম (৳)', 'numeric': True},
    {'f': 'advanceDue', 'label': 'অগ্রিম হওয়ার কথা (৳)', 'numeric': True},
    {'f': 'advancePaid', 'label': 'অগ্রিম পাওয়া গেছে (৳)', 'numeric': True},
    {'f': 'supplierOrder', 'label': 'ACEBOTT অর্ডার নম্বর'},
    {'f': 'shipTracking', 'label': 'শিপিং ট্র্যাকিং নম্বর'},
    {'f': 'courierId', 'label': 'কুরিয়ার ট্র্যাকিং নম্বর'},
    {'f': 'eta', 'label': 'সম্ভাব্য ডেলিভারির তারিখ', 'type': 'date'},
]


def _text(value) -> str:
    """What a page shows for a value from the Sheet: '' for nothing, 0 stays "0"."""
    return '' if value is None else str(value)


def _number(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


@bp.route('/orders/<order_id>/', methods=['GET', 'POST'])
def order_detail(order_id: str):
    """One order: the next step, the customer message, courier booking and all details."""
    problem, errors, typed = '', {}, None

    if request.method == 'POST' and order_id_ok(order_id):
        form = request.form
        booking = form.get('do') == 'book'
        try:
            result = book_courier(order_id, form) if booking else update_order(order_id, form)
        except Exception:  # noqa: BLE001
            log.exception('Admin: change failed %s', order_id)
            result = {
                'ok': False,
                # The Sheet may have finished after we stopped waiting.
                'message': 'উত্তর আসেনি, তবে পার্সেল বুক হয়ে থাকতে পারে। আবার বুক করার আগে নিচের তথ্য আর কুরিয়ারের অ্যাপ দেখে নিন।'
                if booking
                else 'উত্তর আসেনি। সেভ হয়েছে কিনা নিচে দেখে নিন, না হলে আবার করুন।',
                'fields': {},
            }
        if result['ok']:
            return _see_other(f"/admin/orders/{order_id}/?done={'booked' if booking else 'saved'}")
        problem, errors = result['message'], result['fields']
        if errors:
            typed = form

    order, failed = None, ''
    if order_id_ok(order_id):
        try:
            order = get_order(order_id)
        except Exception as err:  # noqa: BLE001
            log.exception('Admin: could not read order %s', order_id)
            failed = load_problem(err)
    status_code = 200 if order else (502 if failed else 404)

    v = order['values'] if order else None
    status = v['status'] if v else ''

    def value(field: str) -> str:
        t = typed.get(field) if typed is not None else None
        return t if isinstance(t, str) else _text((v or {}).get(field))

    nxt = NEXT.get(status)
    next_value = ''
    if nxt and nxt.get('field'):
        next_value = value(nxt['field']) or (_text(v.get('advanceDue')) if nxt['field'] == 'advancePaid' else '')
    can_book = bool(v) and not v.get('courierId') and status in ('Advance received', 'Ordered from supplier', 'In transit', 'Customs', 'Out for delivery')
    courier = v.get('courier') if v and v.get('courier') in COURIERS else None

    return _render(
        'admin/order.html',
        status_code,
        order_id=order_id,
        order=order,
        v=v,
        status=status,
        failed=failed,
        problem=problem,
        errors=errors,
        typed=typed,
        value=value,
        done=request.args.get('done') if request.method == 'GET' else None,
        nxt=nxt,
        next_value=next_value,
        can_book=can_book,
        courier_url=courier_tracking_url(courier, v['courierId']) if courier and v.get('courierId') else None,
        ship_url=shipment_tracking_url(v['shipTracking']) if v and v.get('shipTracking') else None,
        refund=status == 'Cancelled' and _number(v.get('advancePaid') if v else 0) > 0,
        statuses=STATUSES,
        couriers=COURIERS,
        text_fields=TEXT_FIELDS,
        number=_number,
        section='orders',
    )


# ---------------- kits and prices ----------------


@bp.route('/kits/', methods=['GET', 'POST'])
def kits():
    """All kits, hidden ones too, with their prices. The kits are in the database,
    the prices in the Sheet's Prices tab."""
    problem, errors, typed, failed = '', {}, None, ''
    all_kits, prices = [], None
    try:
        all_kits = read_kits()
    except Exception:  # noqa: BLE001
        log.exception('Admin: could not read kits')
        failed = 'কিটের তালিকা আনা যায়নি। একটু পরে পাতাটি রিফ্রেশ করুন।'

    if not failed and request.method == 'POST':
        form = request.form
        try:
            result = save_prices(form, all_kits)
        except Exception:  # noqa: BLE001
            log.exception('Admin: prices not saved')
            result = {'ok': False, 'message': 'উত্তর আসেনি। সেভ হয়েছে কিনা নিচে দেখে নিন, না হলে আবার করুন।', 'fields': {}}
        if result['ok']:
            return _see_other(f"/admin/kits/?done={result['changed']}")
        problem, errors = result['message'], result['fields']
        if errors:
            typed = form

    if not failed:
        try:
            prices = load_prices(all_kits)
        except Exception as err:  # noqa: BLE001
            log.exception('Admin: could not read prices')
            failed = f'{load_problem(err)} তাই দাম দেখানো যাচ্ছে না, তবে কিটের লেখা আর ছবি বদলাতে পারবেন।'

    def query(key: str, pattern: str):
        v = request.args.get(key) if request.method == 'GET' else None
        return v if v and re.fullmatch(pattern, v) else None

    def value(code: str) -> str:
        t = typed.get(f'price-{code}') if typed is not None else None
        return t if isinstance(t, str) else _text((prices or {}).get(code))

    def shown(code: str) -> str:
        """What customers see now for the saved price."""
        p = _text((prices or {}).get(code))
        if re.fullmatch(r'[1-9][0-9]*', p):
            return format_tk(int(p))
        if p:
            return f'"{p}" পড়া যাচ্ছে না'
        return f'পরীক্ষামূলক দাম {format_tk(TEST_PRICE)}' if code == TEST_PRICE_KIT and SITE['testPrices'] else 'দাম শীঘ্রই'

    return _render(
        'admin/kits.html',
        502 if failed else 200,
        failed=failed,
        problem=problem,
        errors=errors,
        prices=prices,
        groups=series_groups(all_kits),
        done=query('done', r'[0-9]{1,3}'),
        added=query('added', r'[A-Z0-9-]{3,12}'),
        deleted=query('deleted', r'[A-Z0-9-]{3,12}'),
        value=value,
        shown=shown,
        section='kits',
    )


def _kit_form_context(kit, typed, errors) -> dict:
    saved = (
        {
            'nameBn': kit['nameBn'],
            'name': kit['name'],
            'series': kit['series'],
            'kind': kit['kind'],
            'summaryBn': kit['summaryBn'],
            'requiresBn': kit['requiresBn'] or '',
            'ageMin': '' if kit['ageMin'] is None else str(kit['ageMin']),
            'learnBn': '\n'.join(kit['learnBn']),
            'specsBn': '\n'.join(kit['specsBn']),
            'inTheBoxBn': '\n'.join(kit['inTheBoxBn']),
            'active': 'yes' if kit['active'] else 'no',
            'version': str(kit['version']),
        }
        if kit
        else {}
    )

    def value(key: str) -> str:
        t = typed.get(key) if typed is not None else None
        return t if isinstance(t, str) else saved.get(key, '')

    return {
        'kit': kit,
        'errors': errors,
        'value': value,
        'limits': LIMITS,
        'series_list': SERIES,
        'kinds': KINDS,
        'more_photos_max': MORE_PHOTOS,
        'lists': [
            {'key': 'learnBn', 'label': 'যা শিখবেন', 'rows': 6, 'hint': 'প্রতি লাইনে একটি।'},
            {'key': 'specsBn', 'label': 'কিটের তথ্য', 'rows': 5, 'hint': 'প্রতি লাইনে একটি, যেমন বোর্ড, কোডিং, টিউটোরিয়াল।'},
            {'key': 'inTheBoxBn', 'label': 'বক্সে যা থাকছে', 'rows': 6, 'hint': 'প্রতি লাইনে একটি। খালি রাখলে "শীঘ্রই যোগ করা হবে" দেখাবে।'},
        ],
    }


@bp.route('/kits/new/', methods=['GET', 'POST'])
def kit_new():
    problem, errors, typed = '', {}, None
    if request.method == 'POST':
        typed = request.form
        try:
            result = save_kit(request.form, request.files, None)
        except Exception:  # noqa: BLE001
            log.exception('Admin: kit not added')
            result = {'ok': False, 'message': 'কিটটি যোগ করা যায়নি। একটু পরে আবার চেষ্টা করুন।', 'errors': {}}
        if result['ok']:
            code = typed_code(request.form)  # on to its price, which is on the list
            return _see_other(f'/admin/kits/?added={code}#p-{code}')
        problem, errors = result['message'], result['errors']
    return _render('admin/kit_new.html', problem=problem, section='kits', **_kit_form_context(None, typed, errors))


@bp.route('/kits/<code>/', methods=['GET', 'POST'])
def kit_edit(code: str):
    """One kit: its text, photo, and whether customers see it. Prices are on the list."""
    problem, errors, typed, kit, failed = '', {}, None, None, False
    try:
        kit = read_kit(code)
        if kit and request.method == 'POST':
            form = request.form
            deleting = form.get('do') == 'delete'
            result = remove_kit(form, kit) if deleting else save_kit(form, request.files, kit)
            if result['ok']:
                return _see_other(f"/admin/kits/?deleted={kit['code']}" if deleting else f"/admin/kits/{kit['code']}/?done=saved")
            problem, errors = result['message'], result['errors']
            if errors:
                typed = form
    except Exception:  # noqa: BLE001
        log.exception('Admin: kit %s', code)
        if kit:
            problem = 'উত্তর আসেনি। সেভ হয়েছে কিনা দেখতে পাতাটি আবার খুলুন।'
        else:
            failed = True
    status_code = 200 if kit else (502 if failed else 404)
    return _render(
        'admin/kit_edit.html',
        status_code,
        failed=failed,
        problem=problem,
        done=request.method == 'GET' and request.args.get('done') == 'saved',
        section='kits',
        **_kit_form_context(kit, typed, errors),
    )


# ---------------- settings ----------------


@bp.route('/settings/', methods=['GET', 'POST'])
def settings_page():
    """Shop settings. The Sheet's Settings tab holds them."""
    problem, errors, typed, group = '', {}, None, ''
    if request.method == 'POST':
        form = request.form
        group = form.get('group', '')
        try:
            result = save_settings(form, (g.get('admin') or {}).get('email', ''))
        except Exception:  # noqa: BLE001
            log.exception('Admin: settings not saved %s', group)
            result = {'ok': False, 'message': 'উত্তর আসেনি। সেভ হয়েছে কিনা নিচে দেখে নিন, না হলে আবার করুন।', 'fields': {}}
        if result['ok']:
            return _see_other(f"/admin/settings/?done={'saved' if result['changed'] else 'same'}&group={group}#{group}")
        problem, errors = result['message'], result['fields']
        if errors:
            typed = form

    data, failed, status_code = None, '', 200
    try:
        data = load_settings()
    except Exception as err:  # noqa: BLE001
        log.exception('Admin: could not read settings')
        failed = load_problem(err)
        status_code = 502

    def value(group_id: str, key: str) -> str:
        t = typed.get(key) if typed is not None and group_id == group else None
        return t if isinstance(t, str) else _text((data or {}).get('values', {}).get(key))

    return _render(
        'admin/settings.html',
        status_code,
        failed=failed,
        problem=problem,
        errors=errors,
        group=group,
        data=data,
        groups=SETTING_GROUPS,
        value=value,
        done=request.args.get('done') if request.method == 'GET' else None,
        done_group=request.args.get('group'),
        closed=bool(data) and data['values'].get('preorderOpen') == 'No',
        section='settings',
    )


# Shared with the templates.
bp.add_app_template_global(to_bn_digits, 'to_bn')
bp.add_app_template_global(format_tk, 'format_tk')
