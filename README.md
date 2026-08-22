# flutterer

A text-first microblog: auth, posting, timelines, likes, comments, follows.
Django + DRF API, React frontend, SQLite locally and MySQL on RDS in production.

## Stack

| Layer | Choice |
|---|---|
| API | Django 6.1 + Django REST Framework, JWT via simplejwt |
| Frontend | Vite + React + Tailwind (not yet scaffolded) |
| Database | SQLite in dev, MySQL/RDS in production, selected by `DB_ENGINE` |
| Media | Local filesystem in dev, S3 in production, selected by `USE_S3` |

## Local setup

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py runserver
```

Demo accounts: `mira`, `theo`, `juno`, `wren`, `sage` — password `flutterer-demo-42`.

## Tests

```bash
cd backend && .venv/bin/python manage.py test
```

## API

Full route list with methods is documented at the top of `backend/config/urls.py`.

## Design tokens

Palette "blush paper": bg `#FDF7F5`, accent-soft `#F6E2E7`, border `#EEDDE1`,
accent `#C4738F`, muted text `#8A7078`, text `#3B2C31`.
Type pairing: Instrument Serif (headings, lowercase wordmark) + Inter (body).
