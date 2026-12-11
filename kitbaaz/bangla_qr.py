# Bangla QR (Bangladesh Bank's interoperable QR, built on the EMVCo
# merchant-presented QR standard). The server only checks that the QR text in
# the Sheet is valid; the thank-you page builds the one-off QR for each order
# with static/js/bangla-qr.js, which has the same rules.
#
# The payload is a list of fields: 2-digit ID, 2-digit length, value.
# Field 63 is a CRC-16/CCITT-FALSE checksum over everything before its value.

import re


def crc16(text: str) -> str:
    """CRC-16/CCITT-FALSE: polynomial 0x1021, start 0xFFFF. Returns 4 uppercase hex digits."""
    crc = 0xFFFF
    for byte in text.encode('utf-8'):
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return f'{crc:04X}'


def _parse_fields(text: str):
    out = []
    i = 0
    while i < len(text):
        field_id, length = text[i : i + 2], text[i + 2 : i + 4]
        if not re.fullmatch(r'[0-9]{2}', field_id) or not re.fullmatch(r'[0-9]{2}', length):
            return None
        value = text[i + 4 : i + 4 + int(length)]
        if len(value) != int(length):
            return None
        out.append((field_id, value))
        i += 4 + int(length)
    return out


def parse_bangla_qr(raw) -> tuple[dict | None, str | None]:
    """Reads and checks a QR's text: (qr, None) or (None, problem). Spaces and
    line breaks from copy-paste are removed."""
    text = re.sub(r'[\r\n\t]', '', str(raw or '')).strip()
    if not text:
        return None, 'empty'
    fields = _parse_fields(text)
    if not fields or fields[0] != ('00', '01'):
        return None, 'not_emv'
    last = fields[-1]
    if last[0] != '63' or len(last[1]) != 4:
        return None, 'not_emv'
    if crc16(text[:-4]) != last[1].upper():
        return None, 'bad_checksum'
    get = lambda fid: next((v for f, v in fields if f == fid), None)  # noqa: E731
    # 58 = country, 53 = currency (050 = Taka).
    if get('58') != 'BD' or get('53') not in (None, '050'):
        return None, 'not_bangladesh'
    return {'fields': fields[:-1], 'merchantName': get('59'), 'city': get('60')}, None
