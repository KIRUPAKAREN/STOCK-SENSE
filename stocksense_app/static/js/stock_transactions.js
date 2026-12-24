/* Stock-In, Stock-Out & Movement History */
(function () {
  const { escapeHtml, showAlert, formatNumber, request } = window.StockSenseAPI;
  let allItems = [];
  let itemById = {};
  let currentPage = 1;

  function typeBadge(type) {
    if (type === "OPENING") return '<span class="badge bg-primary-subtle text-primary border border-primary-subtle">Opening</span>';
    if (type === "STOCK_IN") return '<span class="badge badge-verified">Stock In</span>';
    return '<span class="badge badge-flagged">Stock Out</span>';
  }

  async function loadAllItemsForSelect() {
    // Load paginated items across Item Master for fast dropdown selection
    let page = 1;
    let items = [];
    while (page <= 20) {
      const data = await request(`/api/inventory/items/?page=${page}`);
      items = items.concat(data.results || []);
      if (!data.next) break;
      page += 1;
    }
    allItems = items;
    itemById = {};
    items.forEach((it) => (itemById[it.id] = it));

    const optionsHtml =
      '<option value="">Select an item…</option>' +
      items
        .map(
          (it) =>
            `<option value="${it.id}">${escapeHtml(it.material_code)} — ${escapeHtml(it.name)} (${formatNumber(it.current_stock_qty)} ${escapeHtml(it.uom)})</option>`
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
    updateHints();
  }

  function updateHints() {
    const inItem = itemById[document.getElementById("inItemSelect").value];
    document.getElementById("inAvailableHint").textContent = inItem
      ? `Current balance: ${formatNumber(inItem.current_stock_qty)} ${inItem.uom} • Bin: ${inItem.bin_location || "—"}`
      : "";

    const outItem = itemById[document.getElementById("outItemSelect").value];
    document.getElementById("outAvailableHint").textContent = outItem
      ? `Available to issue: ${formatNumber(outItem.current_stock_qty)} ${outItem.uom} • Bin: ${outItem.bin_location || "—"}`
      : "";
    validateOutQty();
  }

  function validateOutQty() {
    const outItem = itemById[document.getElementById("outItemSelect").value];
    const qtyInput = document.getElementById("outQty");
    const qty = Number(qtyInput.value || 0);
    if (outItem && qty > Number(outItem.current_stock_qty)) {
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
    if (txType) params.set("transaction_type", txType);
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
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3">No stock transactions yet. Import opening stock or post a movement above.</td></tr>';
        return;
      }

      tbody.innerHTML = rows
        .map(
          (t) => `
        <tr>
          <td class="small text-muted">${escapeHtml(new Date(t.created_at).toLocaleString("en-IN"))}</td>
          <td>${typeBadge(t.transaction_type)} ${t.is_sample_data ? '<span class="badge badge-sample">Sample</span>' : ""}</td>
          <td>
            <div class="ss-mono fw-semibold">${escapeHtml(t.material_code)}</div>
            <div class="small text-muted">${escapeHtml(t.item_name)}</div>
          </td>
          <td class="fw-bold ${t.transaction_type === "STOCK_OUT" ? "text-danger" : "text-success"}">
            ${t.transaction_type === "STOCK_OUT" ? "-" : "+"}${formatNumber(t.quantity)} ${escapeHtml(t.uom)}
          </td>
          <td class="ss-mono small">${formatNumber(t.balance_before)} → <strong>${formatNumber(t.balance_after)}</strong></td>
          <td class="ss-mono small">${escapeHtml(t.reference_no || "—")}</td>
          <td class="small">
            <div>${escapeHtml(t.batch_display)}</div>
            <div class="text-muted">${escapeHtml(t.receipt_date_display)}</div>
          </td>
          <td class="small text-muted">${escapeHtml(t.notes || "—")}</td>
        </tr>`
        )
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  document.getElementById("stockInForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const txn = await request("/api/inventory/transactions/stock-in/", {
        method: "POST",
        json: {
          item_id: Number(document.getElementById("inItemSelect").value),
          quantity: document.getElementById("inQty").value,
          reference_no: document.getElementById("inRef").value,
          batch_number: document.getElementById("inBatch").value,
          receipt_date: document.getElementById("inReceiptDate").value || null,
          notes: document.getElementById("inNotes").value,
          is_sample_data: document.getElementById("inIsSample").checked,
        },
      });
      showAlert(
        `Stock In recorded: +${formatNumber(txn.quantity)} ${txn.uom} for ${txn.material_code}. New balance: ${formatNumber(txn.balance_after)} ${txn.uom}.`,
        "success"
      );
      e.target.reset();
      document.getElementById("inIsSample").checked = true;
      await Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("stockOutForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateOutQty()) {
      showAlert("Stock-out blocked: requested quantity exceeds available balance (negative stock is not allowed).", "danger");
      return;
    }
    try {
      const txn = await request("/api/inventory/transactions/stock-out/", {
        method: "POST",
        json: {
          item_id: Number(document.getElementById("outItemSelect").value),
          quantity: document.getElementById("outQty").value,
          reference_no: document.getElementById("outRef").value,
          batch_number: document.getElementById("outBatch").value,
          notes: document.getElementById("outNotes").value,
          is_sample_data: document.getElementById("outIsSample").checked,
        },
      });
      showAlert(
        `Stock Out recorded: -${formatNumber(txn.quantity)} ${txn.uom} for ${txn.material_code}. New balance: ${formatNumber(txn.balance_after)} ${txn.uom}.`,
        "success"
      );
      e.target.reset();
      document.getElementById("outIsSample").checked = true;
      await Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("inItemSelect").addEventListener("change", updateHints);
  document.getElementById("outItemSelect").addEventListener("change", updateHints);
  document.getElementById("outQty").addEventListener("input", validateOutQty);
  document.getElementById("txSearch").addEventListener("input", () => loadTransactions(1));
  document.getElementById("txTypeFilter").addEventListener("change", () => loadTransactions(1));
  document.getElementById("txCatFilter").addEventListener("change", () => loadTransactions(1));
  document.getElementById("txPrevPage").addEventListener("click", () => currentPage > 1 && loadTransactions(currentPage - 1));
  document.getElementById("txNextPage").addEventListener("click", () => loadTransactions(currentPage + 1));

  Promise.all([loadAllItemsForSelect(), loadTransactions(1)]);
})();
