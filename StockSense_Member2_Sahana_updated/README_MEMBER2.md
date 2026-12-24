# StockSense — Member 2 (Sahana) Setup & Testing Guide

**Scope:** Dataset Analysis, Opening Stock Import & Validation, Common Item Master, Stock-In / Stock-Out Transactions, and Verification Queue.  
**Stack (per Phase 2 Architecture Design):** Python + Django + Django REST Framework, Pandas + OpenPyXL, Bootstrap 5 + HTML/CSS/JS, PostgreSQL (via `.env`) with SQLite zero-setup default.

> **Note:** Member 1's executive dashboard/shell and Member 3's warehouse/production/procurement screens are intentionally **not** included here — this folder contains **strictly Member 2's deliverables**.

---

## 1. Key Deliverables

- **Cleaned Datasets & Audit Report (`data/`):**
  - [ROLLCRAFT_Material_Master_cleaned.xlsx](file:///c:/Users/HP/OneDrive/Desktop/StockSense/data/ROLLCRAFT_Material_Master_cleaned.xlsx) — 350 cleaned material master rows, `Dataset Notes`, `Semi-Finished SKU Matrix` (60 SKUs), and `Change Log` (322 edits).
  - [Transaction_data_cleaned.xlsx](file:///c:/Users/HP/OneDrive/Desktop/StockSense/data/Transaction_data_cleaned.xlsx) — cleaned Jan–Nov 2026 monthly stock sheets, `Change Log` (139 edits), and `Needs Review` (58 items).
  - [DATASET_AUDIT_REPORT.md](file:///c:/Users/HP/OneDrive/Desktop/StockSense/data/DATASET_AUDIT_REPORT.md)
- **Django Apps:** `inventory/` (Item Master, Stock-In/Out, Ledger, SKU Matrix) and `opening_stock/` (Import, Validation, Preview, Idempotent Commit, Verification Queue).
- **Standalone UI (Bootstrap 5):** `/opening-stock/`, `/inventory/`, `/inventory/transactions/`, `/inventory/verification/`.
- **Team Integration Contract:** [MEMBER2_INTEGRATION_CONTRACT.md](file:///c:/Users/HP/OneDrive/Desktop/StockSense/docs/MEMBER2_INTEGRATION_CONTRACT.md).

---

## 2. Local Setup & Run Instructions

```powershell
# 1. Activate virtual environment
.venv\Scripts\Activate.ps1

# 2. Install dependencies (already installed if .venv exists)
pip install -r requirements.txt

# 3. Optional: copy .env.example to .env (defaults to SQLite; set DB_ENGINE=postgresql for Postgres)
copy .env.example .env

# 4. Apply migrations
python manage.py migrate

# 5. Preview the cleaned 350-row opening-stock workbook (no stock mutated)
python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --preview-only

# 6. Commit opening stock & 60-SKU matrix once (idempotent — safe to re-run!)
python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --commit --sku-matrix data/ROLLCRAFT_Material_Master_cleaned.xlsx

# 7. Run automated tests
python manage.py test inventory opening_stock

# 8. Start the server
python manage.py runserver
```

Then open:
- Opening Stock Import & Preview: `http://127.0.0.1:8000/opening-stock/`
- Common Item Master: `http://127.0.0.1:8000/inventory/`
- Stock Transactions & Ledger: `http://127.0.0.1:8000/inventory/transactions/`
- Verification Queue & 60-SKU Matrix: `http://127.0.0.1:8000/inventory/verification/`

---

## 3. Manual Test Checklist (Member 2)

1. **Opening Stock Preview & Commit:** Upload `data/ROLLCRAFT_Material_Master_cleaned.xlsx`. Verify summary shows 350 rows, 0 errors, UOM-separated totals (`Nos: 19,926`, `m: 4,030`, `kg: 4,530`, `Set: 892`, `Roll: 1,043`), and 0 Finished Goods. Commit once.
2. **Idempotency / No Double-Counting:** Re-upload the same workbook. Verify all 350 rows show **Skip Existing**, and opening balances remain unchanged.
3. **Item Master:** Switch across all 4 category tabs (`Raw Materials`, `Trading Goods`, `Semi-Finished Goods`, `Finished Goods`), filter by `Packaging` sub-category, search `SPINCORE-02`, register a new sample item (starts at 0 stock), and edit metadata (confirm stock balances cannot be overwritten directly).
4. **Stock-In / Stock-Out & Negative Stock Guard:** Post a valid Stock-In (`+10`) and valid Stock-Out (`-5`) and confirm `balance_before -> balance_after` logs cleanly. Attempt a Stock-Out larger than available stock and confirm both UI and API reject it.
5. **No Fabricated Legacy Data:** Confirm imported records show `Pending Verification` for missing batch number and receipt date, and check the **Verification Queue** shows 212 `FLAGGED` (multi-size shared bins) and 138 `PENDING_VERIFICATION`.
