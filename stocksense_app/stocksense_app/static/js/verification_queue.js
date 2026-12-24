/* Verification Queue & Semi-Finished 60-SKU Matrix */
(function () {
  const { escapeHtml, verificationBadge, request } = window.StockSenseAPI;
  let activeStatus = "";
  let skuMatrix = [];

  function formatLocations(locs) {
    if (!locs || !locs.length) return '<span class="text-muted">—</span>';
    return locs.map((l) => `<span class="ss-mono">${escapeHtml(l.code)}</span>`).join(", ");
  }

  async function loadQueue() {
    const tbody = document.getElementById("vqTableBody");
    const params = activeStatus ? `?status=${encodeURIComponent(activeStatus)}` : "";
    try {
      const data = await request(`/api/opening-stock/verification-queue/${params}`);
      document.getElementById("vqFlaggedCount").textContent = data.counts.flagged;
      document.getElementById("vqPendingCount").textContent = data.counts.pending_verification;
      document.getElementById("vqVerifiedCount").textContent = data.counts.verified;
      document.getElementById("vqTotalLabel").textContent = `Showing ${data.items.length} of ${data.total_matching} record(s)`;

      if (!data.items.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No items require verification for this filter.</td></tr>';
        return;
      }

      tbody.innerHTML = data.items
        .map(
          (it) => `
        <tr>
          <td class="ss-mono fw-semibold">${escapeHtml(it.sku)}</td>
          <td>
            <div class="fw-semibold">${escapeHtml(it.name)}</div>
            ${it.raw_name && it.raw_name !== it.name ? `<div class="small text-muted">Original: ${escapeHtml(it.raw_name)}</div>` : ""}
          </td>
          <td>${verificationBadge(it.verification_status)}</td>
          <td class="small">${formatLocations(it.locations)}</td>
          <td class="small">
            <div>Batch: <span class="text-muted">${escapeHtml(it.batch_display)}</span></div>
            <div>Date: <span class="text-muted">${escapeHtml(it.receipt_date_display)}</span></div>
          </td>
          <td class="small text-muted">${escapeHtml(it.verification_notes || "—")}</td>
        </tr>`
        )
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderMatrix() {
    const q = document.getElementById("matrixSearch").value.trim().toLowerCase();
    const tbody = document.getElementById("matrixTableBody");
    const filtered = skuMatrix.filter(
      (r) => !q || r.roller_family.toLowerCase().includes(q) || r.roller_sku.toLowerCase().includes(q)
    );
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No SKU matrix rows loaded yet. Run <code>python manage.py seed_stocksense</code>.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered
      .map(
        (r) => `
      <tr>
        <td class="fw-semibold">${escapeHtml(r.roller_family)}</td>
        <td class="ss-mono">${escapeHtml(r.roller_sku)}</td>
        <td>${escapeHtml(r.size)}</td>
        <td class="ss-mono">${escapeHtml(r.wound_sleeve_code)}</td>
        <td class="ss-mono">${escapeHtml(r.bearing_fitted_sleeve_code)}</td>
        <td class="ss-mono">${escapeHtml(r.handle_assembly_code)}</td>
      </tr>`
      )
      .join("");
  }

  async function loadMatrix() {
    try {
      skuMatrix = await request("/api/inventory/sku-matrix/");
      renderMatrix();
    } catch (err) {
      document.getElementById("matrixTableBody").innerHTML = `<tr><td colspan="6" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  document.querySelectorAll(".vq-filter").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".vq-filter").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeStatus = btn.dataset.status;
      loadQueue();
    });
  });

  document.getElementById("matrixSearch").addEventListener("input", renderMatrix);

  Promise.all([loadQueue(), loadMatrix()]);
})();
