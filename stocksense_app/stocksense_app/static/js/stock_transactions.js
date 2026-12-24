/* Stock-In, Stock-Out & Movement History (Location-aware via core.services.inventory) */
(function () {
  const { escapeHtml, showAlert, formatNumber, request } = window.StockSenseAPI;
  let itemById = {};
  let allLocations = [];
  let currentPage = 1;

  function typeBadge(type) {
    const map = {
      OPENING_STOCK: ["bg-primary-subtle text-primary border border-primary-subtle", "Opening"],
      STOCK_IN: ["badge-verified", "Stock In"],
      STOCK_OUT: ["badge-flagged", "Stock Out"],
      GOODS_RECEIPT: ["bg-info-subtle text-info-emphasis border border-info-subtle", "GRN"],
      TRANSFER: ["bg-secondary-subtle text-secondary-emphasis border", "Transfer"],
      PROD_CONSUME: ["bg-warning-subtle text-warning-emphasis border", "Prod Consume"],
      PROD_OUTPUT_STORED: ["bg-success-subtle text-success-emphasis border", "Prod Output"],
      STAGE_HANDOFF: ["bg-light text-dark border", "Direct Handoff"],
    };
    const [cls, label] = map[type] || ["bg-light text-dark border", type];
    return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
  }

  async function loadLocations() {
    try {
      const data = await request("/api/inventory/filter-options/");
      allLocations = data.locations || [];
    } catch (_) {
      allLocations = [];
    }
  }

  async function loadAllItemsForSelect() {
    let page = 1;
    let items = [];
    while (page <= 30) {
      const data = await request(`/api/inventory/items/?page=${page}`);
      items = items.concat(data.results || []);
      if (!data.next) break;
      page += 1;
    }
    itemById = {};
    items.forEach((it) => (itemById[it.id] = it));

    const optionsHtml =
      '<option value="">Select an item…</option>' +
      items
        .map(
          (it) =>
            `<option value="${it.id}">${escapeHtml(it.sku)} — ${escapeHtml(it.name)} (${formatNumber(it.current_stock_qty)} ${escapeHtml(it.uom)})</option>`
        )
        .join("");

    const inSel = document.getElementById("inItemSelect");
    const outSel = document.getElementById("outItemSelect");
    const prevIn = inSel.value;
    const prevOut = outSel.value;
    inSel.innerHTML = optionsHtml;
    outSel.innerHTML = optionsHtml;
    if (prevIn) inSel.value = prevIn;
    if (prevOut) outSel.value = prevOut;
    updateInLocations();
    updateOutLocations();
  }

  function updateInLocations() {
    const inItem = itemById[document.getElementById("inItemSelect").value];
    const locSel = document.getElementById("inLocationSelect");
    const hint = document.getElementById("inAvailableHint");
    if (!inItem) {
      hint.textContent = "";
      locSel.innerHTML = '<option value="">Select an item first…</option>';
      return;
    }
    hint.textContent = `Category: ${inItem.category_label} • Total on hand: ${formatNumber(inItem.current_stock_qty)} ${inItem.uom}`;
    const matching = allLocations.filter((l) => l.section === inItem.category);
    const preferred = new Set((inItem.locations || []).map((l) => l.location_id));
    locSel.innerHTML =
      '<option value="">Select destination bin…</option>' +
      matching
        .map(
          (l) =>
            `<option value="${l.id}">${escapeHtml(l.code)} (${l.section}, cap ${formatNumber(l.capacity)})${preferred.has(l.id) ? " ★ current" : ""}</option>`
        )
        .join("");
    if (inItem.locations && inItem.locations.length) {
      locSel.value = String(inItem.locations[0].location_id);
    }
  }

  function updateOutLocations() {
    const outItem = itemById[document.getElementById("outItemSelect").value];
    const locSel = document.getElementById("outLocationSelect");
    const hint = document.getElementById("outAvailableHint");
    if (!outItem) {
      hint.textContent = "";
      locSel.innerHTML = '<option value="">Select an item first…</option>';
      return;
    }
    hint.textContent = `Total available across bins: ${formatNumber(outItem.current_stock_qty)} ${outItem.uom}`;
    const locs = outItem.locations || [];
    if (!locs.length) {
      locSel.innerHTML = '<option value="">No stock in any location</option>';
    } else {
      locSel.innerHTML =
        '<option value="">Select source bin…</option>' +
        locs
          .map(
            (l) =>
              `<option value="${l.location_id}" data-qty="${l.qty}">${escapeHtml(l.code)} — ${formatNumber(l.qty)} ${escapeHtml(outItem.uom)} available</option>`
          )
          .join("");
      locSel.value = String(locs[0].location_id);
    }
    validateOutQty();
  }

  function validateOutQty() {
    const locSel = document.getElementById("outLocationSelect");
    const selectedOpt = locSel.options[locSel.selectedIndex];
    const available = selectedOpt && selectedOpt.dataset.qty ? Number(selectedOpt.dataset.qty) : null;
    const qtyInput = document.getElementById("outQty");
    const qty = Number(qtyInput.value || 0);
    if (available !== null && qty > available) {
      qtyInput.classList.add("is-invalid");
      return false;
    }
    qtyInput.classList.remove("is-invalid");
    return true;
  }

  async function loadTransactions(page = 1) {
    currentPage = page;
    const params = new URLSearchParams({ page: String(page) });
    const search = document.getElementById("txSearch").value.trim();
    const txType = document.getElementById("txTypeFilter").value;
    const cat = document.getElementById("txCatFilter").value;
    if (search) params.set("search", search);
    if (txType) params.set("movement_type", txType);
    if (cat) params.set("category", cat);

    const tbody = document.getElementById("txTableBody");
    try {
      const data = await request(`/api/inventory/transactions/?${params.toString()}`);
      const rows = data.results || [];
      document.getElementById("txPrevPage").disabled = !data.previous;
      document.getElementById("txNextPage").disabled = !data.next;
      const totalPages = Math.max(1, Math.ceil((data.count || 0) / 25));
      document.getElementById("txPageInfo").textContent = `${data.count} record(s) • Page ${currentPage} of ${totalPages}`;

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3">No stock movements recorded yet.</td></tr>';
        return;
      }

      tbody.innerHTML = rows
        .map((t) => {
          const isOut = t.movement_type === "STOCK_OUT" || t.movement_type === "PROD_CONSUME";
          const locText =
            t.from_location_code && t.to_location_code
              ? `${escapeHtml(t.from_location_code)} → ${escapeHtml(t.to_location_code)}`
              : escapeHtml(t.to_location_code || t.from_location_code || "No Storage Event");
          return `
        <tr>
          <td class="small text-muted">${escapeHtml(new Date(t.created_at).toLocaleString("en-IN"))}</td>
          <td>
            <div class="ss-mono small text-muted">${escapeHtml(t.movement_code)}</div>
            ${typeBadge(t.movement_type)}
          </td>
          <td>
            <div class="ss-mono fw-semibold">${escapeHtml(t.sku)}</div>
            <div class="small text-muted">${escapeHtml(t.item_name)}</div>
          </td>
          <td class="fw-bold ${isOut ? "text-danger" : "text-success"}">
            ${isOut ? "-" : "+"}${formatNumber(t.qty)} ${escapeHtml(t.uom)}
          </td>
          <td class="ss-mono small">${locText}</td>
          <td class="ss-mono small">${escapeHtml(t.reference_id || "—")}</td>
          <td class="small">
            <div>${escapeHtml(t.batch_display)}</div>
            <div class="text-muted">${escapeHtml(t.receipt_date_display)}</div>
          </td>
          <td class="small text-muted">${escapeHtml(t.notes || "—")}</td>
        </tr>`;
        })
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  document.getElementById("stockInForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const mov = await request("/api/inventory/transactions/stock-in/", {
        method: "POST",
        json: {
          item_id: Number(document.getElementById("inItemSelect").value),
          location_id: Number(document.getElementById("inLocationSelect").value),
          quantity: document.getElementById("inQty").value,
          reference_no: document.getElementById("inRef").value,
          batch_ref: document.getElementById("inBatch").value,
          receipt_date: document.getElementById("inReceiptDate").value || null,
          notes: document.getElementById("inNotes").value,
        },
      });
      showAlert(
        `Stock In recorded (${mov.movement_code}): +${formatNumber(mov.qty)} ${mov.uom} for ${mov.sku} → ${mov.to_location_code}.`,
        "success"
      );
      e.target.reset();
      await Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("stockOutForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateOutQty()) {
      showAlert("Stock-out blocked: requested quantity exceeds available balance at the selected location.", "danger");
      return;
    }
    try {
      const mov = await request("/api/inventory/transactions/stock-out/", {
        method: "POST",
        json: {
          item_id: Number(document.getElementById("outItemSelect").value),
          location_id: Number(document.getElementById("outLocationSelect").value),
          quantity: document.getElementById("outQty").value,
          reference_no: document.getElementById("outRef").value,
          batch_ref: document.getElementById("outBatch").value,
          notes: document.getElementById("outNotes").value,
        },
      });
      showAlert(
        `Stock Out recorded (${mov.movement_code}): -${formatNumber(mov.qty)} ${mov.uom} for ${mov.sku} from ${mov.from_location_code}.`,
        "success"
      );
      e.target.reset();
      await Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("inItemSelect").addEventListener("change", updateInLocations);
  document.getElementById("outItemSelect").addEventListener("change", updateOutLocations);
  document.getElementById("outLocationSelect").addEventListener("change", validateOutQty);
  document.getElementById("outQty").addEventListener("input", validateOutQty);
  document.getElementById("txSearch").addEventListener("input", () => loadTransactions(1));
  document.getElementById("txTypeFilter").addEventListener("change", () => loadTransactions(1));
  document.getElementById("txCatFilter").addEventListener("change", () => loadTransactions(1));
  document.getElementById("txPrevPage").addEventListener("click", () => currentPage > 1 && loadTransactions(currentPage - 1));
  document.getElementById("txNextPage").addEventListener("click", () => loadTransactions(currentPage + 1));

  (async () => {
    await loadLocations();
    await Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
  })();
})();
