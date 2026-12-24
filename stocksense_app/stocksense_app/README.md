# StockSense — Unified Django + DRF Application

All modules (`core`, `inventory`, `opening_stock`, `warehouse`, `production`, `procurement`) share a single source of truth:
- **Models:** `core.models` (`Item`, `StorageLocation`, `StockBalance`, `StockMovement`, `MonthlyTransactionHistory`, `SemiFinishedSkuMatrix`)
- **Stock mutations:** `core/services/inventory.py` (`stock_in`, `stock_out`, `transfer_stock`, `record_opening_stock`, `record_stage_handoff`)
- **Category codes:** `RAW`, `TRADING`, `SEMI`, `FINISHED` (legacy aliases `RAW_MATERIALS`, `TRADING_GOODS`, `SEMI_FINISHED_GOODS`, `FINISHED_GOODS` are accepted by the API and mapped automatically)
- **Item identifier:** `sku` (legacy `material_code` is accepted by the API and mapped automatically)
- **UI layout:** Unified sidebar shell (`core/templates/core/base.html`) on every page

## Setup & Run (Windows PowerShell)

```powershell
cd "E:\stock sense\stocksense_app\stocksense_app"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Database migrations (uses SQLite by default; set DB_ENGINE=postgresql in .env for PostgreSQL)
python manage.py migrate

# Single idempotent seed command (loads opening stock ONCE + 60-SKU matrix + monthly history)
python manage.py seed_stocksense

# Optional sample procurement & production records
python manage.py seed_procurement
python manage.py seed_production

# Run all tests
python manage.py test core inventory opening_stock warehouse procurement production

# Start the server
python manage.py runserver
```

Open `http://127.0.0.1:8000/`.
