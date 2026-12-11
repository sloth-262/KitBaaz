# The SQLite database: the kit catalogue (kits), the kit photos (photos) and a
# small store for cached data and short-lived notes (kv). Its tables are made by
# the files in migrations/, run in order by `flask --app kitbaaz migrate`.

import glob
import os
import sqlite3
import threading
import time

from flask import g, has_app_context

from . import settings

MIGRATIONS_DIR = os.path.join(settings.ROOT, 'migrations')
_local = threading.local()


def connect() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(settings.DB_PATH) or '.', exist_ok=True)
    # Autocommit: every statement is saved at once.
    con = sqlite3.connect(settings.DB_PATH, timeout=15, isolation_level=None, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA journal_mode = WAL')
    con.execute('PRAGMA busy_timeout = 15000')
    return con


def db() -> sqlite3.Connection:
    """The connection for this request, or for this background thread."""
    if has_app_context():
        if 'db' not in g:
            g.db = connect()
        return g.db
    con = getattr(_local, 'con', None)
    if con is None or getattr(_local, 'path', None) != settings.DB_PATH:
        con = _local.con = connect()
        _local.path = settings.DB_PATH
    return con


def close(_exc=None) -> None:
    con = g.pop('db', None)
    if con is not None:
        con.close()


def migrate(log=print) -> int:
    """Runs the migrations/ files that have not run yet. Returns how many ran."""
    con = connect()
    try:
        # The same table Cloudflare D1 keeps, so a database exported from D1 carries on.
        con.execute(
            'CREATE TABLE IF NOT EXISTS d1_migrations ('
            'id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, '
            'applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)'
        )
        done = {row[0] for row in con.execute('SELECT name FROM d1_migrations')}
        ran = 0
        for path in sorted(glob.glob(os.path.join(MIGRATIONS_DIR, '*.sql'))):
            name = os.path.basename(path)
            if name in done:
                continue
            with open(path, encoding='utf-8') as f:
                sql = f.read()
            try:
                con.executescript(f'BEGIN;\n{sql}\n;INSERT INTO d1_migrations (name) VALUES (\'{name}\');\nCOMMIT;')
            except Exception:
                if con.in_transaction:
                    con.execute('ROLLBACK')
                raise
            log(f'Applied {name}')
            ran += 1
        return ran
    finally:
        con.close()


now = lambda: int(time.time())  # noqa: E731
