# StockSense Migration Task File (`TASKS.md`)

Complete checklist for migrating **Warehouse, Stock Transfer, Production, Procurement, Goods Receipt, and Movement Ledger** from the vanilla JS + `localStorage` POC to **HTML/CSS/JS + Bootstrap 5 · Python/Django/DRF · PostgreSQL**.

> **Reference:** `StockSense_Architecture.pptx`  
> **Target Branch (per team plan):** `feature/warehouse-production-litcha` *(git init was declined — initialize/branch manually when integrating with the team repo)*  
> **Existing POC:** Left untouched (`index.html`, `styles.css`, `server.js`, `package.json`, `js/*`)

---

## Current Status Summary

| Step | Scope | Status | Verification |
| --- | --- | --- | --- |
| **Step 0** | Repo inspection, architecture review, venv + Django/DRF/psycopg install | **DONE** | Python 3.13 `.venv`, Django 5.2.20, DRF 3.18.3, psycopg 3.3.11 |
| **Step 1** | `core` shared models, transactional inventory service, Bootstrap base template, Excel seed command, `INTEGRATION.md` | **DONE (SQLite tests)** — *Pending PostgreSQL run* | 8/8 `core` tests passed (350 master items + 60 FG SKUs + 194 bins + 3,850 history rows) |
| **Step 2** | `warehouse` app (4-section rack/shelf/bin views, bin drawer, Stock Transfer UI & API) | **DONE (SQLite tests)** — *Pending PostgreSQL run* | 5/5 `warehouse` + 8/8 `core` tests passed |
| **Step 3** | `procurement` app (Suppliers, POs, statuses, Goods Receipt with accepted/rejected qty & inventory link) | **DONE (SQLite tests)** — *Pending PostgreSQL run* | 2/2 `procurement` tests passed; 3 sample suppliers & 3 POs seeded |
| **Step 4** | `production` app (routing templates, demand-linked orders, 1–3 stages, material consumption check, direct handoff vs storage) | **DONE (SQLite tests)** — *Pending PostgreSQL run* | 3/3 `production` tests passed (all 6 fixes enforced); 60 templates & 2 orders seeded |
| **Step 5** | Movement Ledger UI + CSV export, end-to-end verification & final `INTEGRATION.md` update | **DONE (SQLite tests)** — *Pending PostgreSQL run* | 18/18 total tests passed; live browser verification running |

---

## Action Required: Local PostgreSQL 18 Setup

`postgresql-x64-18` is **Running** on `127.0.0.1:5432`, and `.env` has been created from `.env.example` (gitignored). Currently `.env` still holds placeholder values for `DB_PASSWORD` and `DJANGO_SECRET_KEY`.

1. Open `.env` and replace:
   - `DJANGO_SECRET_KEY` → any long random string
   - `DB_PASSWORD` → your local PostgreSQL `postgres` user password
   - *(Optional)* adjust `DB_NAME` / `DB_USER` if not using `stocksense_db` / `postgres`
2. Create the database (one-time) — either via pgAdmin 4 or:
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres -h 127.0.0.1 -p 5432 stocksense_db
   ```
3. Run migrations, seed both attached Excel datasets, and run tests on **PostgreSQL**:
   ```powershell
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py seed_stocksense
   .\.venv\Scripts\python.exe manage.py test core --verbosity=2
   ```

---

## Team-of-3 Merge Rules

- Separate Django apps: `core`, `warehouse`, `production`, `procurement`
- `core` owns all shared inventory models (`Item`, `StorageLocation`, `StockBalance`, `StockMovement`, `MonthlyTransactionHistory`)
- All stock changes go through `core/services/inventory.py` (`transaction.atomic()` + `select_for_update()` ordered by PK)
- **Out of scope (owned by teammates):** Dashboard, Opening-Stock Import UI, Item Management CRUD UI
- One shared Bootstrap 5 base template (`core/templates/core/base.html`); each app owns its own templates and JS files
- REST APIs grouped under `/api/<app>/`
- Documentation for teammates maintained in `INTEGRATION.md`

---

## Detailed Task Breakdown

### Step 1 — `core` & Seed Datasets *(DONE — awaiting PostgreSQL run)*
- [x] Create `.gitignore`, `.env.example`, `.env`, `requirements.txt`
- [x] Configure `config/settings.py` (PostgreSQL via `.env`, DRF, `INSTALLED_APPS`) and `config/urls.py`
- [x] Create `core/models.py`:
  - `Item` (`RAW`, `TRADING`, `SEMI`, `FINISHED`, plus roller attributes & nullable `approx_unit_weight_kg`)
  - `StorageLocation` (`WH-MAIN` → `section` → `rack` → `shelf` → `bin`, `CheckConstraint(capacity > 0)`)
  - `StockBalance` (`UniqueConstraint(item, location)`, `CheckConstraint(qty >= 0)`)
  - `StockMovement` (immutable ledger, nullable `batch_ref`, `CheckConstraint` enforcing `STAGE_HANDOFF` has `storage_event=False` & null locations)
  - `MonthlyTransactionHistory` (read-only Jan-26..Nov-26 snapshot flagging spreadsheet anomalies)
- [x] Create `core/services/inventory.py`:
  - `stock_in`, `stock_out`, `transfer_stock`, `record_opening_stock`, `record_stage_handoff`
  - Enforce positive qty, section matching (`location.section == item.category`), capacity limits, negative-stock blocking, deterministic PK locking
- [x] Create shared Bootstrap 5 layout (`core/templates/core/base.html`, `stocksense.css`, `api.js`)
- [x] Copy both attached Excel files into `datasets/`:
  - `datasets/ROLLCRAFT_Revised_350_Material_Master1.xlsx`
  - `datasets/Mock_transaction_data.xlsx`
- [x] Build idempotent `manage.py seed_stocksense` command:
  - 100 Raw Material + 40 Packaging → `RAW` (`140`)
  - 30 Trading → `TRADING`
  - 180 Semi-Finished → `SEMI`
  - 60 Finished Roller SKUs from `Semi-Finished SKU Matrix` → `FINISHED`
  - 194 section-strict storage locations (`RM-*`, `TG-*`, `SF-*`, `FG-*`)
  - 350 opening balances posted via `record_opening_stock()`
  - 3,850 monthly history rows imported (`36` anomalies flagged; live balances strictly `>= 0`)
- [x] Core REST endpoints: `/api/core/items/`, `/api/core/sections/`, `/api/core/movements/`, `/api/core/movements/export/` (CSV), `/api/core/monthly-history/`
- [x] Write `INTEGRATION.md` and `core/tests.py` (8/8 passing)
- [ ] Run `migrate`, `seed_stocksense`, and `test core` against local **PostgreSQL 18** once `.env` password is set

### Step 2 — `warehouse` App & Stock Transfer *(DONE — awaiting PostgreSQL run)*
- [x] Create `warehouse/serializers.py`, `warehouse/api_views.py`, `warehouse/api_urls.py`, `warehouse/views.py`, `warehouse/urls.py`
- [x] APIs under `/api/warehouse/`:
  - `GET / POST /api/warehouse/locations/` (list & add storage bin)
  - `GET /api/warehouse/locations/<id>/` (bin details, balances, recent bin movements)
  - `GET /api/warehouse/floor-map/` (grouped `Section → Rack → Shelf → Bin`)
  - `GET /api/warehouse/balances/` (filterable item balances across bins)
  - `GET / POST /api/warehouse/transfers/` (list history & execute via `core.services.inventory.transfer_stock`)
- [x] Bootstrap 5 templates & JS (`warehouse/templates/warehouse/`, `warehouse/static/warehouse/`):
  - 4-section summary cards (`RAW`, `TRADING`, `SEMI`, `FINISHED`)
  - Rack & Shelf visual grid, Storage Locations table, Item Balances table
  - Bin inspection offcanvas drawer with quick `Transfer →` link
  - Add Storage Location modal
  - Stock Transfer page with live before/after preview, section-match & capacity validation, transfer history
- [x] Tests (`warehouse/tests.py`): floor-map grouping, add location validation, valid transfer, blocked same-bin / cross-section / over-qty / over-capacity transfers
- [x] Update `INTEGRATION.md` and run tests

### Step 3 — `procurement` App & Goods Receipt *(DONE — awaiting PostgreSQL run)*
- [x] Models (`procurement/models.py`):
  - `Supplier` (clearly labelled POC sample records, `is_sample_data=True`)
  - `PurchaseOrder` (`DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`)
  - `PurchaseOrderLine` (`ordered_qty`, `received_qty`, computed `pending_qty`, `unit_cost`)
  - `GoodsReceipt` (GRN)
  - `GoodsReceiptLine` (`accepted_qty`, `rejected_qty`, nullable `batch_ref`, `destination_location`)
- [x] Service (`procurement/services.py`):
  - Only `accepted_qty` calls `core.services.inventory.stock_in(..., movement_type='GOODS_RECEIPT')`
  - Auto-updates PO status (`ORDERED` → `PARTIALLY_RECEIVED` → `RECEIVED`)
  - Blocks over-receipt, section mismatch, capacity overflow, receiving on `DRAFT`/`CANCELLED`/`RECEIVED`
- [x] APIs under `/api/procurement/`: suppliers, purchase-orders, issue, cancel, goods-receipts
- [x] Seed 3 clearly labelled sample suppliers + sample POs/GRNs (`manage.py seed_procurement`)
- [x] Bootstrap 5 UI & JS: Purchase Orders tab (progress bars, line tables), Suppliers tab, GRN tab, Register Supplier modal, Create PO modal, Receive Goods (GRN) modal with accepted/rejected qty & nullable batch field
- [x] Tests (`procurement/tests.py`) covering partial/full GRN, rejected qty exclusion from inventory, over-receipt block, section mismatch, capacity overflow
- [x] Update `INTEGRATION.md` and run tests

### Step 4 — `production` App (3 Configurable Stages) *(DONE — awaiting PostgreSQL run)*
- [x] Models (`production/models.py`):
  - `ProductRoutingTemplate` & `ProductRoutingStage` (seeded from `Semi-Finished SKU Matrix`: 3-stage roller flow, plus sample 1-stage and 2-stage configurations so not all products use 3 stages)
  - `ProductionOrder` (`demand_type`: `CUSTOMER` | `INTERNAL`, `demand_ref`, `planned_qty`, `completed_qty`, `status`)
  - `ProductionStage` (stage 1..3, `enabled`, `output_item`, `produced_qty`, `stored_qty`, `direct_handoff_qty`, `pending_handoff_qty`, `scrap_qty`)
  - `StageRun` & `StageRunConsumption` (`LOCATION` or `WIP_HANDOFF`)
- [x] Service (`production/services.py`) enforcing ALL required fixes:
  - Block stage runs on `CANCELLED` orders
  - Block stage output without material consumption (`len == 0` or total `<= 0`)
  - Block when `stage.produced_qty + output_qty > order.planned_qty`
  - Enforce section match & capacity via `stock_in` when `disposition == 'STORE_INVENTORY'`
  - Log `record_stage_handoff` (`storage_event=False`, zero bin balance change) when `disposition == 'DIRECT_HANDOFF'`
  - Disable direct handoff on the final enabled stage
- [x] APIs under `/api/production/`: templates, orders list/create/detail/cancel, record stage run
- [x] Seed routing templates + 2 sample orders (`manage.py seed_production`)
- [x] Bootstrap 5 UI & JS: orders table, KPI cards, responsive stage pipeline cards, New Production Order modal (1–3 toggles), Record Stage Run modal, order movement history
- [x] Tests (`production/tests.py`) covering all 6 migration fixes + 1/2/3-stage routing + WIP handoff consumption
- [x] Update `INTEGRATION.md` and run tests

### Step 5 — Movement Ledger UI, CSV Export & Final Verification *(DONE — awaiting PostgreSQL run)*
- [x] Build full Bootstrap 5 Movement Ledger view (`/ledger/`) using `/api/core/movements/` and `/api/core/movements/export/`
  - Filters: Event Type (`ALL`, `STORAGE_ONLY`, `OPENING_STOCK`, `STOCK_IN`, `STOCK_OUT`, `GOODS_RECEIPT`, `TRANSFER`, `PROD_CONSUME`, `PROD_OUTPUT_STORED`, `STAGE_HANDOFF`), search
  - Clear visual distinction: `Balance Updated` vs `Direct Stage Handoff (No Storage Event)`
  - Dedicated tab to inspect `MonthlyTransactionHistory` anomalies (the 36 flagged spreadsheet rows)
- [x] Finalize `INTEGRATION.md` with complete API table, models, and merge instructions
- [x] Run full test suite across `core`, `warehouse`, `procurement`, `production` (18/18 passing on SQLite)
- [ ] Run full test suite & seeds against local **PostgreSQL 18** once `DB_PASSWORD` is added to `.env`

---

## Required Fixes Checklist (Tracked Across Steps 1–4)

| # | Rule | Enforced In | Status |
| --- | --- | --- | --- |
| 1 | No stage output without material consumption | `production/services.py` | **DONE & tested (Step 4)** |
| 2 | Stage output cannot exceed planned quantity | `production/services.py` | **DONE & tested (Step 4)** |
| 3 | Block anything exceeding location capacity | `core/services/inventory.py` | **DONE & tested (Step 1–4)** |
| 4 | Items only in the section matching their category | `core/services/inventory.py` | **DONE & tested (Step 1–4)** |
| 5 | No stage runs on cancelled orders | `production/services.py` | **DONE & tested (Step 4)** |
| 6 | Stock can never go negative | `core/services/inventory.py` + DB `CheckConstraint(qty >= 0)` | **DONE & tested (Step 1–4)** |
| 7 | Missing batch info never fabricated | Nullable `batch_ref` in `StockMovement` & `GoodsReceiptLine` | **DONE in `core` (Step 1)** |
| 8 | Direct handoff creates no storage event | `record_stage_handoff()` + DB `CheckConstraint` | **DONE & tested (Step 1)** |
