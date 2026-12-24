/**
 * StockSense ERP - QR & Code 128 Barcode Management Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('qr-barcode');
  if (!user) return;

  const state = StockSenseData.loadState();

  function populateQrOptions() {
    const type = document.getElementById('qrType').value;
    const sel = document.getElementById('qrRecordSelect');
    if (type === 'item') {
      sel.innerHTML = state.items.map((it) => `<option value="${it.code}">${it.code} – ${it.name}</option>`).join('');
    } else {
      sel.innerHTML = state.batches.map((b) => `<option value="${b.batchNumber}">${b.batchNumber} (${b.itemCode})</option>`).join('');
    }
  }

  function populateBarcodeOptions() {
    const sel = document.getElementById('bcRecordSelect');
    const itemOpts = state.items.map((it) => `<option value="${it.code}">Item: ${it.code} – ${it.name}</option>`);
    const batchOpts = state.batches.map((b) => `<option value="${b.batchNumber}">Batch: ${b.batchNumber} (${b.itemCode})</option>`);
    sel.innerHTML = [...itemOpts, ...batchOpts].join('');
  }

  function renderQr() {
    const type = document.getElementById('qrType').value;
    const code = document.getElementById('qrRecordSelect').value;
    const box = document.getElementById('qrCanvasBox');
    box.innerHTML = '';

    let payload = '';
    let metaHtml = '';

    if (type === 'item') {
      const it = state.items.find((x) => x.code === code);
      if (!it) return;
      payload = JSON.stringify({ type: 'ITEM', code: it.code, name: it.name, loc: it.location });
      metaHtml = `
        <div><strong>Item Code:</strong> ${StockSenseApp.escapeHtml(it.code)}</div>
        <div><strong>Name:</strong> ${StockSenseApp.escapeHtml(it.name)}</div>
        <div><strong>Section:</strong> ${StockSenseApp.escapeHtml(it.section)}</div>
        <div><strong>Location:</strong> <code>${StockSenseApp.escapeHtml(it.location)}</code></div>
      `;
    } else {
      const b = state.batches.find((x) => x.batchNumber === code);
      if (!b) return;
      payload = JSON.stringify({ type: 'BATCH', batch: b.batchNumber, item: b.itemCode, loc: b.location });
      metaHtml = `
        <div><strong>Batch Number:</strong> ${StockSenseApp.escapeHtml(b.batchNumber)}</div>
        <div><strong>Item Code:</strong> ${StockSenseApp.escapeHtml(b.itemCode)}</div>
        <div><strong>Available Qty:</strong> ${b.availableQty}</div>
        <div><strong>Location:</strong> <code>${StockSenseApp.escapeHtml(b.location)}</code></div>
      `;
    }

    if (typeof QRCode !== 'undefined') {
      new QRCode(box, { text: payload, width: 120, height: 120 });
    } else {
      box.textContent = code;
    }
    document.getElementById('qrMetaBox').innerHTML = metaHtml;
  }

  function renderBarcode() {
    const val = document.getElementById('bcRecordSelect').value;
    if (!val) return;
    if (typeof JsBarcode !== 'undefined') {
      JsBarcode('#barcodeSvg', val, {
        format: 'CODE128',
        lineColor: '#0f2942',
        width: 2,
        height: 60,
        displayValue: true
      });
    }
    document.getElementById('bcMetaBox').textContent = `Code 128 Barcode Value: ${val}`;
  }

  function lookupCode(query) {
    const q = (query || '').trim().toLowerCase();
    const box = document.getElementById('scanResultBox');
    if (!q) {
      box.innerHTML = '<span class="text-danger">Please enter a code to lookup.</span>';
      return;
    }

    const it = state.items.find((x) => x.code.toLowerCase() === q);
    if (it) {
      const bal = StockSenseData.getItemStock(it.code, state).current;
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="text-success fs-6"><i class="bi bi-check-circle-fill me-1"></i>Item Identified: ${StockSenseApp.escapeHtml(it.code)}</strong>
          ${StockSenseApp.statusBadge(it.category)}
        </div>
        <div><strong>Name:</strong> ${StockSenseApp.escapeHtml(it.name)}</div>
        <div><strong>Available Stock:</strong> ${bal} ${it.uom}</div>
        <div><strong>Storage Location:</strong> <code>${StockSenseApp.escapeHtml(it.location)}</code> (${StockSenseApp.escapeHtml(it.section)})</div>
      `;
      return;
    }

    const b = state.batches.find((x) => x.batchNumber.toLowerCase() === q);
    if (b) {
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="text-primary fs-6"><i class="bi bi-tags-fill me-1"></i>Batch Identified: ${StockSenseApp.escapeHtml(b.batchNumber)}</strong>
          ${StockSenseApp.statusBadge(b.isLegacy ? 'Verification Required' : b.status)}
        </div>
        <div><strong>Item Code:</strong> ${StockSenseApp.escapeHtml(b.itemCode)}</div>
        <div><strong>Available Qty:</strong> ${b.availableQty} / ${b.initialQty}</div>
        <div><strong>Receipt Date:</strong> ${b.receiptDate || 'Batch Information Unavailable – Verification Required'}</div>
        <div><strong>Storage Location:</strong> <code>${StockSenseApp.escapeHtml(b.location)}</code></div>
      `;
      return;
    }

    box.innerHTML = `<span class="text-danger"><i class="bi bi-exclamation-circle me-1"></i>No matching Item or Batch found for "<strong>${StockSenseApp.escapeHtml(query)}</strong>".</span>`;
  }

  document.getElementById('qrType').addEventListener('change', () => { populateQrOptions(); renderQr(); });
  document.getElementById('generateQrBtn').addEventListener('click', renderQr);
  document.getElementById('generateBcBtn').addEventListener('click', renderBarcode);
  document.getElementById('scanLookupBtn').addEventListener('click', () => lookupCode(document.getElementById('scanInput').value));
  document.getElementById('simulateScanBtn').addEventListener('click', () => {
    const sample = state.batches[1]?.batchNumber || 'RM-1001';
    document.getElementById('scanInput').value = sample;
    lookupCode(sample);
    StockSenseApp.showToast(`Simulated scan captured: ${sample}`, 'info');
  });

  populateQrOptions();
  populateBarcodeOptions();
  renderQr();
  renderBarcode();
})();
