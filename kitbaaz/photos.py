# Kit photos, kept in the database (photos table) and served at /photos/<file>.
# Server-only.
#
# The admin page shrinks every photo in the browser before sending it
# (static/js/kit-form.js): always two JPEGs, 1200 x 800 and 720 x 480.
# That also removes what phones hide in photos, such as the place they were taken.
#
# A photo's id is a fingerprint of its content, so a file never changes and
# browsers may keep it for good. A new photo gets a new id.

import hashlib
import re

from .db import db, now
from .kits import photo_in_use

PHOTO_FILE = re.compile(r'^[0-9a-f]{32}(-s)?\.jpg$')

MAX_BYTES = 1_500_000

# A kit's photos: the main one and this many more.
MORE_PHOTOS = 7


def _files(photo_id: str) -> list[str]:
    return [f'{photo_id}.jpg', f'{photo_id}-s.jpg']


def _is_jpeg(data: bytes) -> bool:
    return len(data) > 100 and data[:3] == b'\xff\xd8\xff'


def _read(file) -> bytes | None:
    """The bytes of an uploaded file, or None when nothing was chosen."""
    if file is None:
        return None
    data = file.read(MAX_BYTES + 1)
    return data or None


def _read_upload(large_file, small_file):
    large, small = _read(large_file), _read(small_file)
    if not large and not small:
        return None
    if not large or not small or len(large) > MAX_BYTES or len(small) > MAX_BYTES:
        return 'bad'
    return {'large': large, 'small': small} if _is_jpeg(large) and _is_jpeg(small) else 'bad'


def photo_from_form(files):
    """The main photo in a submitted form: None = none chosen, 'bad' = not what the admin page sends."""
    return _read_upload(files.get('photo'), files.get('photoSmall'))


def more_photos_from_form(files):
    """The photos added to the ones after it: a list, 'bad', or 'many' (more than a kit can have)."""
    large, small = files.getlist('more'), files.getlist('moreSmall')
    if len(large) != len(small):
        return 'bad'
    if len(large) > MORE_PHOTOS:
        return 'many'
    uploads = []
    for big, little in zip(large, small):
        upload = _read_upload(big, little)
        if upload == 'bad':
            return 'bad'
        if upload:
            uploads.append(upload)  # an input with nothing chosen sends one empty file
    return uploads


def store_photo(photo: dict) -> str:
    photo_id = hashlib.sha256(photo['large']).digest()[:16].hex()
    large, small = _files(photo_id)
    con = db()
    for file, data in ((large, photo['large']), (small, photo['small'])):
        con.execute(
            'INSERT INTO photos (file, data, expires_at) VALUES (?, ?, NULL) '
            'ON CONFLICT (file) DO UPDATE SET data = excluded.data, expires_at = NULL',
            (file, data),
        )
    return photo_id


def retire_photo(photo_id: str) -> None:
    """Removes a photo no kit uses any more. It stays for 10 more minutes, for
    pages that were opened or cached just before."""
    if photo_in_use(photo_id):
        return
    for file in _files(photo_id):
        db().execute('UPDATE photos SET expires_at = ? WHERE file = ? AND expires_at IS NULL', (now() + 600, file))


def read_photo(file: str) -> bytes | None:
    if not PHOTO_FILE.fullmatch(file):
        return None
    row = db().execute('SELECT data, expires_at FROM photos WHERE file = ?', (file,)).fetchone()
    if not row or (row['expires_at'] is not None and row['expires_at'] <= now()):
        return None
    return row['data']
