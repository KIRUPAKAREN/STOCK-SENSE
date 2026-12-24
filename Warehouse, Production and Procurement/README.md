# StockSense — Warehouse, Production & Procurement POC

An interactive, zero-dependency manufacturing operations POC covering centralized warehouse management, stock transfers, configurable multi-stage production tracking, procurement with goods receipt, and a unified inventory movement ledger.

> **Sample Data Notice:** All warehouse names, supplier records (`[POC Sample] Supplier A/B/C`), demand references (`CD-SAMPLE-*`, `IR-SAMPLE-*`), SKUs, and quantities are clearly labelled placeholder sample data for demonstration only. No real company data is invented.

## Running Locally

You can launch StockSense in either of two ways:

1. **Direct open:** Double-click `index.html` in any modern browser (classic scripts are used so it works over `file://`).
2. **Local HTTP server (Node.js):**
   ```bash
   npm start
   ```
   Then open `http://localhost:3000`.

State persists automatically in `localStorage`. Use **Reset** in the bottom-left sidebar at any time to restore the initial POC sample dataset, or **Export** to download the current JSON snapshot.

## Modules & Architecture

| Module | File | Key Capabilities |
| --- | --- | --- |
| Warehouse | `js/views/warehouse.js` | One centralized warehouse (`WH-MAIN`) with 4 logical sections (`RAW`, `TRADING`, `SEMI`, `FINISHED`), Rack → Shelf → Bin grid view, Storage Location table, Item Balances, add location/item, bin inspection drawer |
| Stock Transfer | `js/views/transfer.js` | Item/source/destination/quantity form, live before/after balance preview, strict source stock validation, cross-section warning, transfer history |
| Production | `js/views/production.js` | Production orders linked to Customer Demand or Internal Requirement, 1–3 configurable semi-finished stages, stage-wise material consumption, **Store in Warehouse** vs **Direct Stage Handoff (no storage event)** |
| Procurement | `js/views/procurement.js` | Supplier registration, Purchase Orders with Ordered / Received / Pending quantities & auto status (`DRAFT` → `ORDERED` → `PARTIALLY_RECEIVED` → `RECEIVED`), Goods Receipt (GRN) updating inventory balances |
| Movement Ledger | `js/views/ledger.js` | Unified audit trail distinguishing balance-updating storage events from direct stage-to-stage handoffs, with filter, search, and CSV export |
| State Store | `js/store.js` | Single source of truth enforcing atomic validation across all modules |

## Step-by-Step Verification Test Script

1. **Warehouse (4 Logical Sections & Hierarchy):**
   - Open **Warehouse** → click through **Raw Materials**, **Trading Goods**, **Semi-Finished Goods**, **Finished Goods**.
   - Switch between **Rack & Shelf View**, **Storage Locations**, and **Item Balances**.
   - Click bin `SF-C1-S1-B01` to verify semi-finished stock (`SF-CP-ST1`) is stored as real inventory.
   - Click **Add Storage Location**, create `RM-A2-S2-B01` under Raw Materials, and verify it appears in both the Rack/Shelf view and Locations table.

2. **Stock Transfer Validation & Movement:**
   - Open **Stock Transfer**, select `SF-CP-ST1` (`SF-C1-S1-B01`), enter a quantity **greater than available** (e.g., `999`) → submit → confirm it is blocked with an inline validation error.
   - Enter a valid quantity (e.g., `5`), choose destination `SF-C1-S2-B01`, submit → confirm live balance updates, transfer history records `TRF-XXXX`, and **Warehouse** shows `13` at source and `5` at destination.

3. **Production — Flexible Stages (Not All 3 Required):**
   - Open **Production** → inspect `PROD-2026-002` (`FG-BRKT-102`) → confirm only **Stage 1** is enabled while Stages 2 and 3 show **Not Used / Skipped**.
   - Click **New Production Order**, choose `FG-ENCL-103` → confirm only **2 stages** default to enabled. Switch to `FG-PANEL-101` → confirm **3 stages** default to enabled. Create an order linked to an **Internal Requirement**.

4. **Production — Direct Handoff vs Stored Output:**
   - Select `PROD-2026-001` (`FG-PANEL-101`).
   - On **Stage 1**, click **Record Stage Run**, choose **Pass Directly to Stage 2**, submit `4` units → verify the **Movement Ledger** records `STAGE_HANDOFF` with badge **No Storage Event**, and **Warehouse** `SEC-SF` bin balances do **not** increase.
   - Notice **Stage 2** displays the waiting direct WIP handoff units! Click **Record Stage Run** on Stage 2, consume from **Direct WIP (Stage 1)**, choose **Store in Warehouse** (`SF-C1-S1-B02`) → verify `SEC-SF` bin balance increases and ledger logs `PROD_OUTPUT_STORED`.
   - Record **Stage 3** (final enabled stage) → confirm **Direct Handoff** is disabled and output must be stored in `SEC-FG`.

5. **Procurement & Goods Receipt → Inventory Connection:**
   - Open **Procurement** → **Suppliers** → register `[POC Sample] Supplier D — Packaging`.
   - Create a **Purchase Order** for `RM-STEEL-01` (qty `25`), status `ORDERED`.
   - Click **Receive Goods (GRN)** on `PO-2026-001` (currently `PARTIALLY_RECEIVED`) and receive the pending `30` of `RM-STEEL-01` (and `40` of `RM-ALU-02`) into `RM-A1-S1-B01` / `RM-A1-S1-B02`.
   - Verify `PO-2026-001` transitions automatically to **Received** (`0` pending), a new **GRN** appears in the **Goods Receipts / GRN** tab, **Warehouse** balances increase by the exact received quantities, and **Movement Ledger** logs `GOODS_RECEIPT`.
