# Small values that may expire, in the kv table. Server-only.

import json

from .db import db, now


def get(key: str):
    row = db().execute('SELECT value, expires_at FROM kv WHERE key = ?', (key,)).fetchone()
    if not row or (row['expires_at'] is not None and row['expires_at'] <= now()):
        return None
    return row['value']


def get_json(key: str):
    value = get(key)
    if value is None:
        return None
    try:
        return json.loads(value)
    except ValueError:
        return None


def put(key: str, value: str, ttl: int | None = None, meta=None) -> None:
    db().execute(
        'INSERT INTO kv (key, value, meta, expires_at) VALUES (?, ?, ?, ?) '
        'ON CONFLICT (key) DO UPDATE SET value = excluded.value, meta = excluded.meta, expires_at = excluded.expires_at',
        (key, value, json.dumps(meta) if meta is not None else None, now() + ttl if ttl else None),
    )


def delete(key: str) -> None:
    db().execute('DELETE FROM kv WHERE key = ?', (key,))


def list_prefix(prefix: str) -> list[tuple[str, dict]]:
    """(key, meta) of every value whose key starts with prefix and has not expired."""
    rows = db().execute(
        "SELECT key, meta FROM kv WHERE substr(key, 1, ?) = ? AND (expires_at IS NULL OR expires_at > ?)",
        (len(prefix), prefix, now()),
    ).fetchall()
    out = []
    for row in rows:
        try:
            meta = json.loads(row['meta']) if row['meta'] else {}
        except ValueError:
            meta = {}
        out.append((row['key'], meta if isinstance(meta, dict) else {}))
    return out


def add_once(key: str, ttl: int) -> bool:
    """Sets key for ttl seconds unless it is set already. True if this call set it."""
    con = db()
    con.execute('DELETE FROM kv WHERE key = ? AND expires_at <= ?', (key, now()))
    cur = con.execute(
        'INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING', (key, '1', now() + ttl)
    )
    return cur.rowcount > 0


def clean_up() -> None:
    """Removes expired values and photos."""
    con = db()
    con.execute('DELETE FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ?', (now(),))
    con.execute('DELETE FROM photos WHERE expires_at IS NOT NULL AND expires_at <= ?', (now(),))
