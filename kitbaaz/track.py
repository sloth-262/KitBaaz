# Order tracking for the customer's tracking page (/track/). Server-only.
#
# The Tracking ID is made by the Sheet when Shakil confirms the advance
# (Status "Advance received"), and sent to the customer in the WhatsApp draft.
# The Sheet answers with the order's status, dates and tracking numbers only:
# never the name, phone or address.

import re
import threading
import time
from datetime import datetime, timedelta, timezone

from . import settings
from .sheet import post_to_sheet, sheet_configured
from .site import uri_component


def normalize_tracking_id(raw) -> str | None:
    """"h5rt j8f9", "H5RT-J8F9" -> "H5RTJ8F9". None if it cannot be a Tracking ID."""
    tracking_id = re.sub(r'[^A-Z0-9]', '', str(raw or '').upper())
    return tracking_id if re.fullmatch(r'[A-HJKMNP-Z2-9]{8}', tracking_id) else None


def format_tracking_id(tracking_id: str) -> str:
    return f'{tracking_id[:4]}-{tracking_id[4:]}'


# The Sheet takes 1-3 s, so answers are kept for a minute. A customer who
# refreshes sees changes within a minute; every other visit is instant.
CACHE_S = 60
_cache: dict[str, tuple[float, dict | None]] = {}
_lock = threading.Lock()


def get_tracking(tracking_id: str) -> dict | None:
    with _lock:
        hit = _cache.get(tracking_id)
    if hit and time.time() - hit[0] < CACHE_S:
        return hit[1]

    if not sheet_configured() and settings.DEV:
        return _demo_order() if tracking_id == 'DEMQ2PXK' else None

    reply = post_to_sheet({'action': 'track', 'trackingId': tracking_id})
    order = None
    if reply.get('ok'):
        order = reply.get('order')
    elif reply.get('error') != 'not_found':
        raise RuntimeError(f"Sheet rejected track: {reply.get('error')}")

    with _lock:
        if len(_cache) > 500:
            _cache.clear()
        _cache[tracking_id] = (time.time(), order)
    return order


def _demo_order() -> dict:
    """Local development without a Sheet: /track/?t=DEMQ2PXK shows this."""

    def day(n: int) -> str:
        return (datetime.now(timezone.utc) + timedelta(days=n)).isoformat().replace('+00:00', 'Z')

    return {
        'orderId': 'KB-DEV-0001',
        'trackingId': 'DEMQ-2PXK',
        'kit': 'স্মার্ট হোম কিট (QE001)',
        'quantity': 1,
        'status': 'Customs',
        'history': [
            {'status': 'Advance received', 'date': day(-9)},
            {'status': 'Ordered from supplier', 'date': day(-8)},
            {'status': 'In transit', 'date': day(-5)},
            {'status': 'Customs', 'date': day(-1)},
        ],
        'price': 4500,
        'advancePaid': 2250,
        'balance': 2250,
        'eta': {'from': day(1), 'to': day(5), 'typed': False},
        'deliveredAt': None,
        'shipTracking': 'YT2433100012345',
        'courier': None,
        'courierId': None,
    }


# ---------------- couriers ----------------
#
# Public tracking pages, so the tracking page can link to where the parcel is now.
# The Sheet books parcels with these couriers (KitBaaz > Book courier) and
# saves the ID that goes in these links in the "Courier tracking ID" column.
# Checked 2026-12: Pathao and RedX from their developer docs.


def courier_tracking_url(courier: str, courier_id: str) -> str | None:
    v = uri_component(courier_id.strip())
    if courier == 'Steadfast':
        # Steadfast's direct links (/t/...) use a long code sent in its own SMS,
        # not the tracking code its API returns, so this opens its tracking page
        # with the code filled in.
        return f'https://steadfast.com.bd/tracking?q={v}'
    if courier == 'Pathao':
        return f'https://merchant.pathao.com/tracking?consignment_id={v}'
    if courier == 'RedX':
        return f'https://redx.com.bd/track-global-parcel/?trackingId={v}'
    return None


def shipment_tracking_url(number: str) -> str:
    """International leg: 17TRACK works out the carrier from the number itself."""
    return f'https://www.17track.net/en/track?nums={uri_component(number.strip())}'
