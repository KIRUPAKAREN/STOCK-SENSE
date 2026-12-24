# StockSense — Member 2 Cleaned Dataset Audit Report

**Prepared by:** Member 2 – Sahana (Dataset Analysis, Opening Stock and Inventory Management)  
**Active Cleaned Workbooks in `data/`:**
1. [ROLLCRAFT_Material_Master_cleaned.xlsx](file:///c:/Users/HP/OneDrive/Desktop/StockSense/data/ROLLCRAFT_Material_Master_cleaned.xlsx) (`Material Master`, `Dataset Notes`, `Semi-Finished SKU Matrix`, `Change Log`)
2. [Transaction_data_cleaned.xlsx](file:///c:/Users/HP/OneDrive/Desktop/StockSense/data/Transaction_data_cleaned.xlsx) (`RAW MATERIAL`, `PACKAGING`, `TRADING`, `SEMI-FINISHED`, `Change Log`, `Needs Review`)

> Old uncleaned / superseded files (`raw_material_master.csv`, `opening_stock_verified.csv`, `dataset_notes.csv`, `semi_finished_sku_matrix.csv`, `scripts/audit_dataset.js`) have been removed.

---

## 1. Material Master Summary (`ROLLCRAFT_Material_Master_cleaned.xlsx`)

- **Total Master Records:** **350** unique materials (0 duplicate codes, 0 duplicate names, 0 missing required fields, 0 negative opening quantities).
- **Semi-Finished SKU Matrix:** **60** roller SKUs × 3 production stages (`180` items), loaded directly from the `Semi-Finished SKU Matrix` sheet.
- **Change Log Applied (322 edits):**
  - `Blank stage filled` (**170**): non-SF items filled with `Not applicable` (normalized to blank in Django for `semi_finished_stage`).
  - `Size format standardised` (**140**): `2-inch` → `2 inch`, etc. across `RM` and `PK`.
  - `Repeated word in name` (**12**): Packaging names cleaned (e.g., `Clear 2-inch Roller Protective Sleeve`, `Ocean Blue 6-inch Roller Carton`).
- **Category Split:**
  - `Raw Material`: 100 · `Packaging`: 40 *(mapped under `RAW_MATERIALS` logical section with `sub_category='Packaging'` pending team confirmation)*
  - `Trading`: 30 (`TRADING_GOODS`)
  - `Semi-Finished`: 180 (`SEMI_FINISHED_GOODS` — 60 Wound Sleeve, 60 Bearing-Fitted Sleeve, 60 Handle Assembly)
  - `Finished Goods`: **0** (ready for future item registration; no fabricated stock)
- **Opening Stock Totals (Strictly Separated by UOM — never totaled together):**
  - `Nos`: **19,926** (282 items) · `m`: **4,030** (24 items) · `kg`: **4,530** (30 items) · `Set`: **892** (7 items) · `Roll`: **1,043** (7 items)
- **Remaining Operational / Verification Flags:**
  - **12 / 12** racks are mixed-category (intentional warehouse challenge).
  - **84 / 134** bins hold multiple items; **40** bins mix multiple sizes (**212** items marked `FLAGGED`).
  - **350 / 350** items have no legacy batch numbers or receipt dates → left blank, displayed as **`Pending Verification`**.

---

## 2. Transaction Ledger Summary (`Transaction_data_cleaned.xlsx`)

- **Change Log Applied (139 edits):**
  - `Closing recalculated`: **70**
  - `Inward spike corrected from next opening`: **43**
  - `Repeated word in name`: **12**
  - `Negative stock corrected from next opening`: **10**
  - `Negative opening replaced by previous closing`: **4**
- **Unresolved Items in `Needs Review` Sheet (58 entries):**
  - `Opening differs from previous closing`: **50**
  - `Very large inward, no later month to confirm`: **6** (e.g., `Ivory 2-inch Polished Steel Rod`: 3,411; `White 6-inch Grip Blank`: 1,587; `Black Medium Paint Edger`: 4,068; `Black Small Paint Grid`: 4,207; `Ivory 4-inch Roller Shrink Film`: 1,814)
  - `Stock goes negative`: **2** (`RAW MATERIAL` row 35 Nov-26 Closing **`-13`**, `PACKAGING` row 39 Nov-26 Closing **`-40`**)
  - Breakdown by sheet: `RAW MATERIAL`: 21 · `TRADING`: 16 · `SEMI-FINISHED`: 11 · `PACKAGING`: 10
- **Import Rule:** Opening stock in the POC is loaded **once** directly from `ROLLCRAFT_Material_Master_cleaned.xlsx` (matches Jan-26 Opening). `Transaction_data_cleaned.xlsx` is retained as the cleaned monthly reference; those 58 `Needs Review` entries should be reconciled before posting historical monthly transactions into the live ledger.
