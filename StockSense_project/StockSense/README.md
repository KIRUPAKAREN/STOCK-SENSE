# StockSense
    python -m venv .venv
    .venv\Scripts\activate        (Mac/Linux: source .venv/bin/activate)
    pip install -r requirements.txt
    python manage.py migrate
    python manage.py seed
    python manage.py runserver
Open http://127.0.0.1:8000 . Users: admin, store, buyer, maker. Password: demo12345 (development only).

API: /api/items/ (GET, POST), /api/movements/ (GET, POST), /api/state/ (GET, PUT).
Items and stock movements have real tables. Other modules share one JSON record (last save wins).
