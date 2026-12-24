# StockSense – Integrated Manufacturing Inventory, Procurement & Warehouse Management System

## Overview
**StockSense** is a frontend-only Proof of Concept (POC) for an integrated manufacturing ERP system covering inventory, procurement, warehouse management, batch/FIFO tracking, demand-based production, QR/barcode identification, stock intelligence, and reporting.

> **Note:** This phase is **Frontend Only** using HTML5, CSS3, Bootstrap 5, and Vanilla JavaScript with `localStorage` persistence and clearly labelled demonstration data. Backend integration with Python, Django, Django REST Framework, and PostgreSQL is planned for future phases.

## Technology Stack
- **Frontend:** HTML5, CSS3, JavaScript (ES6+), Bootstrap 5.3, Bootstrap Icons, Chart.js, QRCode.js, JsBarcode
- **Persistence (POC):** Browser `localStorage`
- **Planned Backend:** Python, Django, Django REST Framework, PostgreSQL, Pandas, OpenPyXL, Python QR/Code 128 & ML libraries

## Project Structure
```text
StockSense/
├── index.html                  # Entry point (redirects to dashboard or login)
├── login.html                  # Role-based simulated login screen
├── pages/                      # 13 ERP module pages
│   ├── dashboard.html
│   ├── users.html
│   ├── items.html
│   ├── inventory.html
│   ├── opening-stock.html
│   ├── procurement.html
│   ├── goods-receipt.html
│   ├── warehouse.html
│   ├── batch-fifo.html
│   ├── production.html
│   ├── qr-barcode.html
│   ├── stock-intelligence.html
│   └── reports.html
├── assets/
│   ├── css/
│   │   ├── style.css
│   │   ├── dashboard.css
│   │   ├── components.css
│   │   └── responsive.css
│   ├── js/
│   │   ├── api-service.js      # DRF-ready fetch() service layer
│   │   ├── mock-data.js        # Demonstration dataset & localStorage state store
│   │   ├── app.js              # Shared utilities, modals, toasts, auth helpers
│   │   ├── navigation.js       # Shared sidebar, topbar, role visibility, global search
│   │   └── <module>.js         # Module-specific logic
│   └── images/
│       └── logo.svg
├── README.md
└── .gitignore
```

## Running Locally
Because the application uses multi-page navigation and standard web assets, serve the `StockSense` folder over a local HTTP server:

```bash
cd StockSense
python -m http.server 8080
```
Then open `http://localhost:8080/login.html` or `http://localhost:8080/index.html` in your browser.

## Future Backend Integration
`assets/js/api-service.js` defines `StockSenseAPI` with a configurable `API_BASE_URL` and `fetch()` wrappers structured for Django REST Framework endpoints (`/api/v1/...`).
