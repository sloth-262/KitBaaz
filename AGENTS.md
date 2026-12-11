## Development

The website is a Flask app (Python 3.11+) in `kitbaaz/`. See README.md for the full setup.

```
pip install -r requirements-dev.txt
flask --app kitbaaz migrate          # once, and again when migrations/ has new files; without it the site shows no kits
flask --app kitbaaz run --debug      # http://127.0.0.1:5000
python -m pytest                     # tests
```

Settings and secrets go in `.env` (copy `.env.example`). If `.env` points at the live Google Sheet, the local
admin page changes real orders: practise with `npm run fake-sheet` instead.

The browser has copies of the order rules (`kitbaaz/static/js/rules.js` = `kitbaaz/order.py`) and the Bangla QR
rules (`kitbaaz/static/js/bangla-qr.js` = `kitbaaz/bangla_qr.py`). Change both together.

Node.js is only needed for `apps-script/` (the Google Sheet's script): `npm run test:apps-script`, `npm run fake-sheet`.

## Documentation

- Flask: https://flask.palletsprojects.com
- Jinja templates: https://jinja.palletsprojects.com/en/stable/templates/
