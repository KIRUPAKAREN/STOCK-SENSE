/* Stock Transfer UI Controller (Bootstrap 5 + DRF API) */
(function () {
  const { get, post, esc, fmtNum, fmtDateTime, toast } = window.StockSenseAPI;

  let allBalances = [];
  let allLocations = [];

  function uniqueStockedItems() {
    const map = new Map();
    allBalances.forEach(b => {
      if (!map.has(b.item)) {
        map.set(b.item, {
          id: b.item,
          sku: b.item_sku,
          name: b.item_name,
          category: b.item_category,
          uom: b.uom,
          totalQty: 0,
        });
      }
      map.get(b.item).totalQty += Number(b.qty);
    });
    return Array.from(map.values()).sort((a, b) => a.sku.localeCompare(b.sku));
  }

  function populateItems(selectedItemId) {
    const sel = document.getElementById('trfItem');
    const items = uniqueStockedItems();
    sel.innerHTML = `<option value="">Select an item to transfer…</option>` + items.map(i =>
      `<option value="${i.id}" ${String(selectedItemId) === String(i.id) ? 'selected' : ''}>${esc(i.sku)} — ${esc(i.name)} [${esc(i.category)}] (${fmtNum(i.totalQty)} ${esc(i.uom)})</option>`
    ).join('');
  }

  function populateSourcesAndDestinations(itemId, selectedSrcId) {
    const srcSel = document.getElementById('trfSrc');
    const dstSel = document.getElementById('trfDst');
    const srcHint = document.getElementById('trfSrcHint');
    const dstHint = document.getElementById('trfDstHint');
    const maxBtn = document.getElementById('trfUseMax');

    if (!itemId) {
      srcSel.innerHTML = `<option value="">Select an item first…</option>`;
      dstSel.innerHTML = `<option value="">Select an item first…</option>`;
      srcHint.textContent = '';
      dstHint.textContent = '';
      maxBtn.classList.add('d-none');
      renderPreview();
      return;
    }

    const itemBals = allBalances.filter(b => String(b.item) === String(itemId));
    const category = itemBals[0]?.item_category;

    srcSel.innerHTML = `<option value="">Select source bin…</option>` + itemBals.map(b =>
      `<option value="${b.location}" ${String(selectedSrcId) === String(b.location) ? 'selected' : ''}>${esc(b.location_code)} (${esc(b.rack)}/${esc(b.shelf)}) — Avail: ${fmtNum(b.qty)}</option>`
    ).join('');

    const validDstLocs = allLocations.filter(l => l.section === category && String(l.id) !== String(srcSel.value));
    dstSel.innerHTML = `<option value="">Select destination bin…</option>` + validDstLocs.map(l => {
      const free = Math.max(0, Number(l.capacity) - Number(l.occupied_qty));
      return `<option value="${l.id}">${esc(l.code)} (${esc(l.rack)}/${esc(l.shelf)}) — Free: ${fmtNum(free)} / ${fmtNum(l.capacity)}</option>`;
    }).join('');

    dstHint.textContent = `Filtered to section ${category} (strict category match).`;
    updateSrcHint();
    renderPreview();
  }

  function updateSrcHint() {
    const itemId = document.getElementById('trfItem').value;
    const srcId = document.getElementById('trfSrc').value;
    const srcHint = document.getElementById('trfSrcHint');
    const maxBtn = document.getElementById('trfUseMax');
    const bal = allBalances.find(b => String(b.item) === String(itemId) && String(b.location) === String(srcId));
    if (bal) {
      srcHint.innerHTML = `Available: <strong>${fmtNum(bal.qty)} ${esc(bal.uom)}</strong>`;
      maxBtn.textContent = `Use max available (${fmtNum(bal.qty)})`;
      maxBtn.classList.remove('d-none');
      maxBtn.onclick = () => {
        document.getElementById('trfQty').value = Number(bal.qty);
        renderPreview();
      };
    } else {
      srcHint.textContent = '';
      maxBtn.classList.add('d-none');
    }
  }

  function renderPreview() {
    const wrap = document.getElementById('trfPreview');
    const itemId = document.getElementById('trfItem').value;
    const srcId = document.getElementById('trfSrc').value;
    const dstId = document.getElementById('trfDst').value;
    const qty = Number(document.getElementById('trfQty').value) || 0;

    if (!itemId || (!srcId && !dstId)) {
      wrap.innerHTML = `<div class="text-center text-muted py-4 small">Select an item, source bin, destination bin, and quantity to preview exact before/after balances.</div>`;
      return;
    }

    const srcBal = allBalances.find(b => String(b.item) === String(itemId) && String(b.location) === String(srcId));
    const dstBal = allBalances.find(b => String(b.item) === String(itemId) && String(b.location) === String(dstId));
    const dstLoc = allLocations.find(l => String(l.id) === String(dstId));
    const uom = srcBal?.uom || dstBal?.uom || '';

    const srcAvail = srcBal ? Number(srcBal.qty) : 0;
    const dstCurr = dstBal ? Number(dstBal.qty) : 0;
    const dstSpace = dstLoc ? Math.max(0, Number(dstLoc.capacity) - Number(dstLoc.occupied_qty)) : null;

    const overQty = srcId && qty > srcAvail;
    const overCap = dstLoc && qty > dstSpace;

    wrap.innerHTML = `
      <div class="wh-preview-box">
        <div class="border rounded-3 p-3 bg-light">
          <div class="small text-uppercase fw-bold text-muted">Source</div>
          <div class="ss-mono fw-bold">${esc(srcBal?.location_code || 'Not selected')}</div>
          <div class="small fw-semibold ${overQty ? 'text-danger' : 'text-secondary'} mt-1">
            ${srcId ? `${fmtNum(srcAvail)} → ${fmtNum(srcAvail - qty)} ${esc(uom)}` : '—'}
          </div>
        </div>
        <div class="text-center text-primary fs-4"><i class="bi bi-arrow-right-circle-fill"></i></div>
        <div class="border rounded-3 p-3 bg-light">
          <div class="small text-uppercase fw-bold text-muted">Destination</div>
          <div class="ss-mono fw-bold">${esc(dstLoc?.code || 'Not selected')}</div>
          <div class="small fw-semibold ${overCap ? 'text-danger' : 'text-success'} mt-1">
            ${dstLoc ? `${fmtNum(dstCurr)} → ${fmtNum(dstCurr + qty)} ${esc(uom)}` : '—'}
          </div>
          ${dstLoc ? `<div class="small text-muted">Free space: ${fmtNum(dstSpace)}</div>` : ''}
        </div>
      </div>
      ${overQty ? `<div class="alert alert-danger small py-2 mt-3 mb-0">Quantity exceeds available stock (${fmtNum(srcAvail)}) at source bin.</div>` : ''}
      ${overCap ? `<div class="alert alert-danger small py-2 mt-2 mb-0">Quantity exceeds available destination capacity (${fmtNum(dstSpace)}).</div>` : ''}
    `;
  }

  async function loadHistory() {
    const movs = await get('/api/warehouse/transfers/');
    document.getElementById('trfHistoryCount').textContent = movs.length;
    const tbody = document.getElementById('trfHistoryBody');
    if (!movs.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No stock transfers recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = movs.map(m => `
      <tr>
        <td class="ss-mono fw-bold">${esc(m.reference_id)}</td>
        <td><div class="ss-mono fw-semibold">${esc(m.item_sku)}</div><div class="small text-muted">${esc(m.item_name)}</div></td>
        <td class="ss-mono">${esc(m.from_location_code || '—')}</td>
        <td class="ss-mono fw-semibold text-primary">${esc(m.to_location_code || '—')}</td>
        <td class="text-end ss-mono fw-bold">${fmtNum(m.qty)} <span class="small fw-normal text-muted">${esc(m.uom)}</span></td>
        <td class="small text-muted">${esc(m.notes || '—')}</td>
        <td class="small text-muted">${fmtDateTime(m.created_at)}</td>
      </tr>
    `).join('');
  }

  async function loadData(prefillItem, prefillSrc) {
    const [bals, locs] = await Promise.all([
      get('/api/warehouse/balances/'),
      get('/api/warehouse/locations/'),
    ]);
    allBalances = bals;
    allLocations = locs;
    populateItems(prefillItem || '');
    if (prefillItem) {
      populateSourcesAndDestinations(prefillItem, prefillSrc || '');
    } else {
      populateSourcesAndDestinations('', '');
    }
    await loadHistory();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    loadData(params.get('item'), params.get('src'));

    document.getElementById('trfItem').addEventListener('change', e => {
      populateSourcesAndDestinations(e.target.value, '');
    });
    document.getElementById('trfSrc').addEventListener('change', () => {
      const itemId = document.getElementById('trfItem').value;
      const srcId = document.getElementById('trfSrc').value;
      populateSourcesAndDestinations(itemId, srcId);
    });
    document.getElementById('trfDst').addEventListener('change', renderPreview);
    document.getElementById('trfQty').addEventListener('input', renderPreview);

    document.getElementById('trfClear').addEventListener('click', () => {
      document.getElementById('transferForm').reset();
      document.getElementById('trfErr').classList.add('d-none');
      populateSourcesAndDestinations('', '');
    });

    document.getElementById('transferForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('trfErr');
      errEl.classList.add('d-none');
      try {
        const mov = await post('/api/warehouse/transfers/', {
          item: Number(document.getElementById('trfItem').value),
          source_location: Number(document.getElementById('trfSrc').value),
          dest_location: Number(document.getElementById('trfDst').value),
          qty: document.getElementById('trfQty').value,
          notes: document.getElementById('trfNotes').value,
        });
        toast(`Transferred ${fmtNum(mov.qty)} ${mov.uom} (${mov.reference_id}).`, 'success');
        document.getElementById('trfQty').value = '';
        document.getElementById('trfNotes').value = '';
        await loadData('', '');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });
  });
})();
