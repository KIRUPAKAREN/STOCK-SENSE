# StockSense (combined app)

    python -m venv .venv
    .\.venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    python manage.py migrate
    python manage.py seed_stocksense
    python manage.py seed_production
    python manage.py seed_procurement
    python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --commit --sku-matrix data/ROLLCRAFT_Material_Master_cleaned.xlsx
    python manage.py runserver

Open http://127.0.0.1:8000/

Note: Inventory pages and Warehouse/Production/Procurement pages still use separate stock tables.
