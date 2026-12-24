# StockSense — Team Integration Guide (`INTEGRATION.md`)

This document defines the shared **`core`** data models, transactional inventory service functions, and REST API contracts used across all three teammates' modules.

> **Branch & Scope:** Feature work targets `feature/warehouse-production-litcha`. The Dashboard, Item Master CRUD UI, and Opening Stock Import UI are owned by teammates and intentionally excluded here.

## 1. Environment & Database Setup

1. Copy `.env.example` to `.env` and set your PostgreSQL credentials (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`).
2. Create virtual environment & install dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```
3. Run migrations & seed the attached sample datasets:
   ```powershell
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py seed_stocksense
   ```
   - `datasets/ROLLCRAFT_Revised_350_Material_Master1.xlsx` → **350 master records** (100 Raw Material + 40 Packaging in `RAW`, 30 in `TRADING`, 180 in `SEMI`) + **60 Finished Roller SKUs** (`FINISHED`) from `Semi-Finished SKU Matrix`.
   - `datasets/Mock_transaction_data.xlsx` → **Jan-26 to Nov-26 monthly history** stored read-only in `MonthlyTransactionHistory` with negative/reconciliation anomalies flagged (`has_anomaly=True`) so live `StockBalance` never goes negative.

## 2. Shared Models (`core.models`)

| Model | Purpose | Key Constraints |
| --- | --- | --- |
| `Item` | Master record (`RAW`, `TRADING`, `SEMI`, `FINISHED`) with optional roller attributes (`roller_family`, `roller_sku`, `semi_finished_stage`, `approx_unit_weight_kg`) | `sku` unique, `unit_cost >= 0`, `reorder_point >= 0` |
| `StorageLocation` | Bin inside `WH-MAIN` (`section`, `rack`, `shelf`, `bin`, `capacity`) | `code` unique, `capacity > 0` |
| `StockBalance` | Real on-hand balance per `(item, location)` | `UniqueConstraint(item, location)`, `CheckConstraint(qty >= 0)` |
| `StockMovement` | Immutable audit ledger (storage events + non-storage stage handoffs) | `movement_code` unique, `qty > 0`, `STAGE_HANDOFF` enforces `storage_event=False` & null locations |
| `MonthlyTransactionHistory` | Read-only snapshot from `Mock_transaction_data.xlsx` | `UniqueConstraint(item, month_label)` |

**Batch data rule (per `StockSense_Architecture.pptx`):** `batch_ref` is nullable (`null=True, blank=True`). Never fabricate batch numbers when missing.

## 3. Shared Stock Service (`core.services.inventory`)

**Rule:** Every teammate module (Opening Stock, Stock-In, Stock-Out, Warehouse Transfer, Goods Receipt, Production) MUST mutate `StockBalance` exclusively through these functions. All functions run inside `transaction.atomic()` with `select_for_update()` row locking (locations locked in ascending PK order to avoid deadlocks).

```python
from core.services.inventory import (
    InventoryError,
    stock_in,
    stock_out,
    transfer_stock,
    record_opening_stock,
    record_stage_handoff,
)
```

| Function | Signature / Behavior |
| --- | --- |
| `stock_in(item, location, qty, movement_type='STOCK_IN', reference_type, reference_id, notes='', batch_ref=None)` | Validates `qty > 0`, active location, `location.section == item.category`, and `occupied + qty <= location.capacity`. Increments `StockBalance` and creates `StockMovement(storage_event=True)`. |
| `stock_out(item, location, qty, movement_type='STOCK_OUT', reference_type, reference_id, notes='', batch_ref=None)` | Locks balance, validates `qty <= available` (never negative), decrements/deletes zero balance, creates `StockMovement(storage_event=True)`. |
| `transfer_stock(item, source_location, dest_location, qty, reference_id='', notes='', batch_ref=None)` | Validates distinct locations, `dest_location.section == item.category`, source balance, and destination capacity. Moves atomically and logs `TRANSFER`. |
| `record_opening_stock(item, location, qty, reference_id='OPENING-IMPORT', notes='', batch_ref=None)` | Wrapper for teammate Opening Stock module (`movement_type='OPENING_STOCK'`). |
| `record_stage_handoff(item, qty, from_stage, to_stage, reference_id, notes='')` | Logs `STAGE_HANDOFF` with `storage_event=False`, `from_location=None`, `to_location=None`. **Does not touch `StockBalance`.** |

All domain validation errors raise `InventoryError` (subclass of `ValueError`).

## 4. Shared REST API Endpoints (`/api/core/`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/core/items/` | Read-only item lookup (`?category=`, `?sub_category=`, `?search=`, `?limit=`) |
| `GET` | `/api/core/sections/` | Live summary across the 4 logical sections in `WH-MAIN` |
| `GET` | `/api/core/movements/` | Audit ledger (`?type=`, `?storage_event=`, `?item=`, `?location=`, `?search=`) |
| `GET` | `/api/core/movements/export/` | Download filtered Movement Ledger as CSV |
| `GET` | `/api/core/monthly-history/` | Imported Jan-26..Nov-26 monthly snapshots (`?sku=`, `?anomalies=1`) |

## 5. Warehouse & Stock Transfer REST API (`/api/warehouse/`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/warehouse/locations/` | List storage bins with occupancy, utilization %, and stored contents (`?section=`, `?search=`, `?active_only=`) |
| `POST` | `/api/warehouse/locations/` | Create a new storage bin inside `WH-MAIN` (validates unique uppercase code and `capacity > 0`) |
| `GET` | `/api/warehouse/locations/<id>/` | Bin inspection drawer payload: metadata, live balances, recent movements |
| `GET` | `/api/warehouse/floor-map/` | Nested `Section → Rack → Shelf → Bin` hierarchy for the Rack & Shelf View |
| `GET` | `/api/warehouse/balances/` | Item balances across bins (`?section=`, `?item=`, `?search=`) |
| `GET` | `/api/warehouse/transfers/` | Transfer movement history (`TRANSFER` entries) |
| `POST` | `/api/warehouse/transfers/` | Execute validated atomic transfer via `core.services.inventory.transfer_stock()` |

**HTML Pages:** `/warehouse/` (4 sections, Rack/Shelf View, Locations, Balances, Bin Drawer, Add Location modal) and `/warehouse/transfers/` (Transfer form, live preview, rules, history).

## 6. Procurement & Goods Receipt REST API (`/api/procurement/`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/procurement/suppliers/` | List registered suppliers with PO count and pending qty |
| `POST` | `/api/procurement/suppliers/` | Register a supplier (`is_sample_data` flagged) |
| `GET` | `/api/procurement/purchase-orders/` | List POs with line-level `ordered_qty`, `received_qty`, `pending_qty` (`?status=`) |
| `POST` | `/api/procurement/purchase-orders/` | Create a `DRAFT` or `ORDERED` PO |
| `GET` | `/api/procurement/purchase-orders/<id>/` | Retrieve a single PO |
| `POST` | `/api/procurement/purchase-orders/<id>/issue/` | Issue a `DRAFT` PO (`→ ORDERED`) |
| `POST` | `/api/procurement/purchase-orders/<id>/cancel/` | Cancel an unreceived PO |
| `GET` | `/api/procurement/goods-receipts/` | List posted GRNs (accepted qty, rejected qty, nullable `batch_ref`) |
| `POST` | `/api/procurement/goods-receipts/` | Post GRN atomically; only `accepted_qty` calls `stock_in(GOODS_RECEIPT)` and updates PO status |

**HTML Page:** `/procurement/` (Purchase Orders, Suppliers, Goods Receipts / GRN tabs + modals).

## 7. Production Tracking REST API (`/api/production/`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/production/templates/` | Configurable 1/2/3-stage routing templates seeded from `Semi-Finished SKU Matrix` |
| `GET` | `/api/production/orders/` | List production orders (`?status=`) |
| `POST` | `/api/production/orders/` | Create demand-linked order (`CUSTOMER` / `INTERNAL`) with 1–3 configurable stages |
| `GET` | `/api/production/orders/<id>/` | Order detail + linked `StockMovement` history |
| `POST` | `/api/production/orders/<id>/cancel/` | Cancel order (blocks all further stage runs) |
| `POST` | `/api/production/orders/<id>/stages/<stage_number>/runs/` | Record stage consumption + output (`STORE_INVENTORY` or `DIRECT_HANDOFF`) |

**All 6 Migration Fixes Enforced:**
1. No stage output without material consumption.
2. Stage output cannot exceed `planned_qty`.
3. Location capacity strictly enforced under row lock.
4. Items only placed in bins matching their category (`location.section == item.category`).
5. No stage runs allowed on `CANCELLED` orders.
6. Stock can never go negative (service check + PostgreSQL `CheckConstraint(qty >= 0)`).

**HTML Pages:** `/production/` and `/ledger/` (with CSV export + Source Sheet Anomalies tab).
