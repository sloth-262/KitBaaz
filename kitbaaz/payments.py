# Online payments after SSLCommerz: recording a verified payment in the Sheet,
# and the safety net for payments whose callbacks got lost. Server-only.
#
# A payment normally reaches the Sheet when the customer comes back from
# SSLCommerz (/api/pay/success) or when SSLCommerz calls /api/pay/ipn: whichever
# comes first confirms the order, and the Sheet treats the second as a repeat.
# If both are lost (browser closed, network trouble, IPN not retried), the money
# is paid but the order still says Pre-order.
#
# So every payment attempt is remembered when it starts, and every 15 minutes
# (start_safety_net below, or `flask --app kitbaaz sweep-payments` from a
# scheduler) SSLCommerz is asked about each open attempt. A completed payment is
# recorded the normal way. An attempt is forgotten once it is recorded or once
# it clearly went nowhere.

import logging
import threading
import time

from . import store
from .sheet import post_to_sheet
from .sslcommerz import find_payments, sslcommerz_configured, verify_payment

log = logging.getLogger(__name__)

PREFIX = 'pay:'

# ---------------- open attempts ----------------


def remember_attempt(tran_id: str, order_id: str) -> None:
    # Expires by itself in 3 days, in case it is never cleaned up.
    store.put(PREFIX + tran_id, '', ttl=3 * 24 * 60 * 60, meta={'orderId': order_id, 'startedAt': int(time.time() * 1000)})


def forget_attempt(tran_id: str) -> None:
    store.delete(PREFIX + tran_id)


def open_attempts() -> list[dict]:
    return [
        {'tranId': key[len(PREFIX) :], 'orderId': str(meta.get('orderId') or ''), 'startedAt': int(meta.get('startedAt') or 0)}
        for key, meta in store.list_prefix(PREFIX)
    ]


# ---------------- recording ----------------


def record_payment(val_id: str) -> dict:
    """{'ok': True, payment, confirmed, trackingId} or {'ok': False, 'reason': 'not_paid' | 'sheet'}."""
    payment = verify_payment(val_id)
    if not payment:
        return {'ok': False, 'reason': 'not_paid'}
    reply = post_to_sheet({'action': 'onlinePaid', 'payment': payment})
    if not reply.get('ok'):
        log.error('Sheet did not record the online payment %s: %s', payment, reply.get('error'))
        return {'ok': False, 'reason': 'sheet'}
    # The Sheet has it now: the safety net no longer needs to look for it.
    try:
        forget_attempt(payment['tranId'])
    except Exception:  # noqa: BLE001
        log.exception('Could not forget payment attempt')
    tracking = reply.get('trackingId')
    return {
        'ok': True,
        'payment': payment,
        'confirmed': bool(reply.get('confirmed')),
        'trackingId': tracking if isinstance(tracking, str) else None,
    }


# ---------------- the safety net ----------------

MINUTE = 60_000
# Leave fresh attempts alone: the customer is probably still on the payment page.
SETTLE_MS = 5 * MINUTE
# Nothing paid after 2 hours: the customer gave up (SSLCommerz sessions expire
# well before that). A payment still "pending" at the bank is kept for a day.
GIVE_UP_MS = 2 * 60 * MINUTE
KEEP_MS = 24 * 60 * MINUTE
# The rest wait for the next run.
PER_RUN = 12


def sweep_payments(now_ms: int | None = None) -> dict:
    now_ms = int(time.time() * 1000) if now_ms is None else now_ms
    report = {'open': 0, 'checked': 0, 'recorded': [], 'dropped': 0, 'errors': []}
    if not sslcommerz_configured():
        return report

    attempts = open_attempts()
    report['open'] = len(attempts)
    due = sorted((a for a in attempts if now_ms - a['startedAt'] >= SETTLE_MS), key=lambda a: a['startedAt'])[:PER_RUN]

    for a in due:
        age = now_ms - a['startedAt']
        try:
            report['checked'] += 1
            found = find_payments(a['tranId'])
            paid = next((p for p in found if p['status'] in ('VALID', 'VALIDATED')), None)
            if paid:
                result = record_payment(paid['valId'])
                # record_payment forgets the attempt once the Sheet has it. If the Sheet
                # was unreachable, the attempt stays and is tried again next run.
                if result['ok']:
                    report['recorded'].append(a['tranId'])
                else:
                    report['errors'].append(f"{a['tranId']}: {result['reason']}")
                continue
            pending = any(p['status'] == 'PENDING' for p in found)
            if age > KEEP_MS or (not pending and age > GIVE_UP_MS):
                forget_attempt(a['tranId'])
                report['dropped'] += 1
        except Exception as err:  # noqa: BLE001
            report['errors'].append(f"{a['tranId']}: {err}")
    return report


def run_safety_net() -> dict:
    report = sweep_payments()
    if report['checked'] or report['errors']:
        log.info('Payment safety net %s', report)
    if report['errors']:
        log.error('Payment safety net errors %s', report['errors'])
    return report


def start_safety_net(every_minutes: int = 15) -> None:
    """Runs the safety net in this process every few minutes. With several server
    processes, a lock in the database lets only one of them run each time."""

    def loop():
        while True:
            time.sleep(every_minutes * 60)
            try:
                if store.add_once('payment-sweep-lock', every_minutes * 60 - 30):
                    run_safety_net()
                    store.clean_up()
            except Exception:  # noqa: BLE001
                log.exception('Payment safety net failed')

    threading.Thread(target=loop, name='payment-safety-net', daemon=True).start()
