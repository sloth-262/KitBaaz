# The kit catalogue in the database (table in migrations/). Server-only.
# Public pages do not read it directly: they use the cached copy in
# kitbaaz/site_data.py (get_kits).
#
# version goes up with every change. The admin page sends back the one it was
# showing, so an old page cannot overwrite a newer change.

from .catalog import SERIES
from .db import db


def to_lines(text: str) -> list[str]:
    """The lists are stored as text, one item per line."""
    return [line.strip() for line in (text or '').split('\n') if line.strip()]


def _from_row(r) -> dict:
    return {
        'code': r['code'],
        'slug': r['code'].lower(),
        'name': r['name'],
        'nameBn': r['name_bn'],
        'series': r['series'],
        'kind': r['kind'],
        'requiresBn': r['requires_bn'] or None,
        'summaryBn': r['summary_bn'],
        'ageMin': r['age_min'],
        'photo': r['photo'],
        'morePhotos': to_lines(r['more_photos']),
        'inTheBoxBn': to_lines(r['box_bn']),
        'learnBn': to_lines(r['learn_bn']),
        'specsBn': to_lines(r['specs_bn']),
        'active': r['visible'] == 1,
        'version': r['version'],
    }


def _to_row(k: dict) -> dict:
    """Everything but the code, which never changes, and the order."""
    return {
        'series': k['series'],
        'kind': k['kind'],
        'age_min': k['ageMin'],
        'name': k['name'],
        'name_bn': k['nameBn'],
        'summary_bn': k['summaryBn'],
        'requires_bn': k['requiresBn'] or '',
        'learn_bn': '\n'.join(k['learnBn']),
        'specs_bn': '\n'.join(k['specsBn']),
        'box_bn': '\n'.join(k['inTheBoxBn']),
        'photo': k['photo'],
        'more_photos': '\n'.join(k['morePhotos']),
        'visible': 1 if k['active'] else 0,
    }


def read_kits() -> list[dict]:
    """Every kit, hidden ones too, in the order the site shows them."""
    rows = db().execute('SELECT * FROM kits ORDER BY sort, code').fetchall()
    order = [s['id'] for s in SERIES]
    place = lambda k: order.index(k['series']) if k['series'] in order else -1  # noqa: E731
    return sorted((_from_row(r) for r in rows), key=place)  # keeps the order within a series


def read_kit(code: str) -> dict | None:
    row = db().execute('SELECT * FROM kits WHERE code = ?', (code.upper(),)).fetchone()
    return _from_row(row) if row else None


def insert_kit(k: dict) -> bool:
    """Adds the kit at the end of its series. False if the code is already used."""
    row = {'code': k['code'], **_to_row(k)}
    columns = list(row)
    sql = (
        f"INSERT INTO kits ({', '.join(columns)}, sort) "
        f"SELECT {', '.join('?' for _ in columns)}, COALESCE(MAX(sort), 0) + 1 FROM kits WHERE true "
        'ON CONFLICT (code) DO NOTHING'
    )
    return db().execute(sql, list(row.values())).rowcount > 0


def update_kit(k: dict, version: int) -> bool:
    """False if the kit changed since `version`, or is gone."""
    row = _to_row(k)
    assignments = ', '.join(f'{column} = ?' for column in row)
    sql = f'UPDATE kits SET {assignments}, version = version + 1 WHERE code = ? AND version = ?'
    return db().execute(sql, [*row.values(), k['code'], version]).rowcount > 0


def delete_kit(code: str, version: int) -> bool:
    """Only a hidden kit can be deleted. False if it is shown, changed or gone."""
    cur = db().execute('DELETE FROM kits WHERE code = ? AND version = ? AND visible = 0', (code, version))
    return cur.rowcount > 0


def photo_in_use(photo: str) -> bool:
    row = db().execute('SELECT code FROM kits WHERE photo = ?1 OR instr(more_photos, ?1) > 0 LIMIT 1', (photo,)).fetchone()
    return row is not None
