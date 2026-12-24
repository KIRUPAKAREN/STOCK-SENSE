# Member 2 (Sahana) — Integration Contract for Members 1 & 3

This document defines the shared data models and REST APIs owned by **Member 2 (Sahana)** so **Kirupakaren (Member 1)** and **Litcha (Member 3)** can integrate without editing Member 2's core files or breaking stock rules.

---

## 1. Shared Django Models (Single Source of Truth)

- `inventory.models.Item`
  - Key fields: `material_code` (unique), `name`, `raw_name`, `category` (`RAW_MATERIALS`, `TRADING_GOODS`, `SEMI_FINISHED_GOODS`, `FINISHED_GOODS`), `sub_category` (`Raw Material`, `Packaging`, `Trading`, `Semi-Finished`, `Finished Goods`), `uom` (`Nos`, `m`, `kg`, `Set`, `Roll`), `size`, `roller_family`, `roller_sku`, `semi_finished_stage`, `approx_unit_weight_kg`, `opening_stock_qty`, `current_stock_qty`, `reorder_level`, `opening_stock_loaded`, `warehouse`, `rack`, `shelf`, `bin_location`, `batch_number` (blank if unverified), `receipt_date` (null if unverified), `verification_status`, `verification_notes`, `is_sample_data`.
- `inventory.models.StockTransaction`
  - Immutable ledger with `transaction_type` (`OPENING`, `STOCK_IN`, `STOCK_OUT`), `quantity`, `balance_before`, `balance_after`, `reference_no`, `notes`, `batch_number`, `receipt_date`, `is_sample_data`, `created_at`.
  - Database-enforced `UniqueConstraint`: only **one** `OPENING` transaction per item.
  - Database-enforced `CheckConstraint`: `balance_after >= 0` and `quantity > 0`.
- `inventory.models.SemiFinishedSkuMatrix`
  - Maps all **60 roller SKUs** to their 3 stage material codes (`Wound Sleeve`, `Bearing-Fitted Sleeve`, `Handle Assembly`).

---

## 2. How Member 1 (Kirupakaren — Dashboard & Shell) Integrates

1. Mount Member 2's standalone routes inside your sidebar navigation:
   - Opening Stock Import: `/opening-stock/`
   - Item Master: `/inventory/`
   - Stock Transactions: `/inventory/transactions/`
   - Verification Queue & SKU Matrix: `/inventory/verification/`
2. Fetch live dashboard figures directly from Member 2's APIs (no hardcoded numbers):
   - `GET /api/inventory/categories/` — item counts, UOM-separated `opening_stock_by_uom` and `current_stock_by_uom`, `estimated_current_weight_kg`, `flagged_count`, `pending_verification_count`.
   - `GET /api/inventory/transactions/` — recent movements for dashboard feed.
   - `GET /api/opening-stock/verification-queue/` — counts of `flagged` / `pending_verification` / `verified` items.
3. **Important display rule:** Never sum `Nos + m + kg + Set + Roll` into a single combined quantity tile. Display separate UOM totals or estimated mass (`kg`).

---

## 3. How Member 3 (Litcha — Warehouse, Production & Procurement) Integrates

1. **Always mutate stock through `inventory.services`**, never by editing `Item.current_stock_qty` directly:
   - Goods Receipt / Stored Semi-Finished Output → `record_stock_in(...)`
   - Material Consumption / Issue → `record_stock_out(...)` *(automatically blocks negative stock!)*
2. Use `SemiFinishedSkuMatrix` (`GET /api/inventory/sku-matrix/`) to wire the 3 configurable production stages (`Wound Sleeve`, `Bearing-Fitted Sleeve`, `Handle Assembly`) to actual `SF-xxx` item codes.
3. Preserve `batch_number=""` and `receipt_date=None` whenever verified data is unavailable; label any demo suppliers/POs with `is_sample_data=True`.

---

## 4. Complete REST API Surface (Member 2)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/inventory/categories/` | Category summary (UOM-separated totals) |
| `GET` | `/api/inventory/filter-options/` | Distinct dropdown options for filters |
| `GET, POST` | `/api/inventory/items/` | List/search/filter or register new item |
| `GET, PUT, PATCH` | `/api/inventory/items/<id>/` | Retrieve/edit metadata (stock qty protected) |
| `GET` | `/api/inventory/items/<id>/transactions/` | Item-level movement history |
| `GET` | `/api/inventory/transactions/` | Global stock movement history |
| `POST` | `/api/inventory/transactions/stock-in/` | Atomic Stock-In |
| `POST` | `/api/inventory/transactions/stock-out/` | Atomic Stock-Out (no negative stock) |
| `GET` | `/api/inventory/sku-matrix/` | 60 roller SKUs × 3 stages |
| `GET` | `/api/opening-stock/batches/` | Import batch history |
| `POST` | `/api/opening-stock/preview/` | Upload CSV/XLSX for validation preview |
| `GET` | `/api/opening-stock/batches/<id>/` | Inspect staged rows, warnings & errors |
| `POST` | `/api/opening-stock/batches/<id>/commit/` | Commit previewed batch idempotently |
| `POST` | `/api/opening-stock/batches/<id>/cancel/` | Cancel previewed batch |
| `GET` | `/api/opening-stock/verification-queue/` | Items flagged or pending verification |
