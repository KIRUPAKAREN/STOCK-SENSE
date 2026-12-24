/* Opening Stock Import, Validation Preview & Idempotent Commit */
(function () {
  const { escapeHtml, showAlert, formatNumber, verificationBadge, request } = window.StockSenseAPI;
  let currentBatchId = null;
  let currentBatchStatus = null;

  function statusBadge(status) {
    if (status === "IMPORTED") return '<span class="badge badge-verified">Imported</span>';
    if (status === "CANCELLED") return '<span class="badge bg-secondary-subtle text-secondary">Cancelled</span>';
    return '<span class="badge badge-pending">Previewed</span>';
  }

  function actionBadge(action) {
    if (action === "CREATE") return '<span class="badge text-bg-success">Create</span>';
    if (action === "SKIP_EXISTING") return '<span class="badge text-bg-secondary">Skip Existing</span>';
    return '<span class="badge text-bg-danger">Error</span>';
  }

  async function loadBatches() {
    const tbody = document.getElementById("batchesTableBody");
    try {
      const data = await request("/api/opening-stock/batches/");
      const rows = data.results || data;
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3">No imports yet. Upload a CSV or XLSX file to preview.</td></tr>';
        return;
      }
      tbody.innerHTML = rows
        .map(
          (b) => `
        <tr>
          <td class="ss-mono">#${b.id}</td>
          <td>
            <div class="fw-semibold">${escapeHtml(b.file_name)}</div>
            <div class="small text-muted">${escapeHtml(b.sheet_name || "CSV")} ${b.is_sample_data ? '<span class="badge badge-sample ms-1">Sample</span>' : ""}</div>
          </td>
          <td>${statusBadge(b.status)}</td>
          <td>${b.total_rows}</td>
          <td class="text-success fw-semibold">${b.create_count}</td>
          <td class="text-secondary">${b.skip_existing_count}</td>
          <td class="${b.error_count ? "text-danger fw-bold" : "text-muted"}">${b.error_count}</td>
          <td>
            <button class="btn btn-sm btn-outline-primary py-0 px-2" data-view-batch="${b.id}">View</button>
          </td>
        </tr>`
        )
        .join("");

      tbody.querySelectorAll("[data-view-batch]").forEach((btn) => {
        btn.addEventListener("click", () => loadBatchDetail(btn.dataset.viewBatch));
      });
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  async function loadBatchDetail(batchId) {
    currentBatchId = batchId;
    const search = document.getElementById("pvSearch").value.trim();
    const action = document.getElementById("pvActionFilter").value;
    const warningsOnly = document.getElementById("pvWarningsOnly").checked;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (action) params.set("action", action);
    if (warningsOnly) params.set("warnings_only", "true");

    try {
      const data = await request(`/api/opening-stock/batches/${batchId}/?${params.toString()}`);
      const b = data.batch;
      const summary = b.summary_json || {};
      currentBatchStatus = b.status;

      document.getElementById("previewPanel").classList.remove("d-none");
      document.getElementById("pvBatchId").textContent = b.id;
      document.getElementById("pvMeta").textContent =
        `${b.file_name} • Status: ${b.status_label} • Uploaded by ${b.created_by} • Est. opening weight: ${formatNumber(summary.estimated_opening_weight_kg || 0)} kg (planning estimate)`;

      document.getElementById("pvTotal").textContent = b.total_rows;
      document.getElementById("pvCreate").textContent = b.create_count;
      document.getElementById("pvSkip").textContent = b.skip_existing_count;
      document.getElementById("pvErrors").textContent = b.error_count;
      document.getElementById("pvWarnings").textContent = b.warning_count;
      document.getElementById("pvMultiSize").textContent = summary.multi_size_shared_bins_count || 0;

      const dupBanner = document.getElementById("pvDuplicateBanner");
      if (summary.file_previously_imported) {
        dupBanner.classList.remove("d-none");
        dupBanner.innerHTML =
          "<strong>Idempotency Notice:</strong> This exact file hash was already imported earlier. Any existing items will be skipped so opening stock is <strong>never counted twice</strong>.";
      } else if (b.skip_existing_count > 0) {
        dupBanner.classList.remove("d-none");
        dupBanner.innerHTML = `<strong>Duplicate Protection:</strong> ${b.skip_existing_count} item(s) already exist in the Item Master and will be skipped.`;
      } else {
        dupBanner.classList.add("d-none");
      }

      const uomTotals = summary.opening_stock_by_uom || {};
      document.getElementById("pvUomTotals").innerHTML =
        Object.entries(uomTotals)
          .map(([u, total]) => `<span class="badge bg-light text-dark border px-2 py-1"><strong>${formatNumber(total)}</strong> ${escapeHtml(u)}</span>`)
          .join("") || '<span class="text-muted small">No valid rows</span>';

      const catTotals = summary.category_counts || {};
      document.getElementById("pvCatTotals").innerHTML =
        Object.entries(catTotals)
          .map(([c, cnt]) => `<span class="badge bg-light text-dark border px-2 py-1">${escapeHtml(c.replace(/_/g, " "))}: <strong>${cnt}</strong></span>`)
          .join("") +
        (summary.finished_goods_in_file === 0
          ? ' <span class="badge badge-pending">Finished Goods: 0 (not in file)</span>'
          : "");

      const btnCommit = document.getElementById("btnCommitBatch");
      const btnCancel = document.getElementById("btnCancelBatch");
      btnCommit.disabled = b.status !== "PREVIEWED" || b.error_count > 0 || b.create_count === 0;
      btnCancel.disabled = b.status !== "PREVIEWED";

      document.getElementById("pvRowCountLabel").textContent = `Showing ${data.rows.length} of ${data.total_filtered_rows} row(s)`;

      const body = document.getElementById("pvRowsBody");
      if (!data.rows.length) {
        body.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-3">No rows match current filters.</td></tr>';
        return;
      }

      body.innerHTML = data.rows
        .map((r) => {
          const issues = [
            ...(r.errors || []).map((e) => `<div class="text-danger">• ${escapeHtml(e)}</div>`),
            ...(r.warnings || []).map((w) => `<div class="text-warning-emphasis">• ${escapeHtml(w)}</div>`),
          ].join("");
          return `
          <tr>
            <td class="ss-mono">${r.row_number}</td>
            <td>${actionBadge(r.action)}</td>
            <td class="ss-mono fw-semibold">${escapeHtml(r.material_code)}</td>
            <td>
              <div>${escapeHtml(r.material_name)}</div>
              ${r.raw_material_name && r.raw_material_name !== r.material_name ? `<div class="small text-muted">Raw: ${escapeHtml(r.raw_material_name)}</div>` : ""}
            </td>
            <td>
              <div>${escapeHtml(r.category.replace(/_/g, " "))}</div>
              <div class="small text-muted">${escapeHtml(r.sub_category)}</div>
            </td>
            <td class="fw-semibold">${formatNumber(r.opening_stock_qty)} ${escapeHtml(r.uom)}</td>
            <td>
              <div>${escapeHtml(r.size || "—")}</div>
              ${r.raw_size && r.raw_size !== r.size ? `<div class="small text-muted">Raw: ${escapeHtml(r.raw_size)}</div>` : ""}
            </td>
            <td class="ss-mono small">${escapeHtml(r.bin_location || "—")}</td>
            <td>${verificationBadge(r.verification_status)}</td>
            <td class="small" style="min-width: 240px;">${issues || '<span class="text-muted">Clean</span>'}</td>
          </tr>`;
        })
        .join("");
    } catch (err) {
      showAlert(err.message, "danger");
    }
  }

  document.getElementById("previewUploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById("datasetFile");
    if (!fileInput.files.length) return;
    const btn = document.getElementById("btnRunPreview");
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Validating…';
    try {
      const fd = new FormData();
      fd.append("file", fileInput.files[0]);
      fd.append("created_by", document.getElementById("uploadedBy").value.trim() || "Sahana (Member 2)");
      fd.append("is_sample_data", document.getElementById("isSampleUpload").checked ? "true" : "false");
      const batch = await request("/api/opening-stock/preview/", { method: "POST", body: fd });
      showAlert(`Preview created (Batch #${batch.id}): ${batch.create_count} to create, ${batch.skip_existing_count} skipped, ${batch.error_count} error(s). Review before committing.`, "info");
      await loadBatches();
      await loadBatchDetail(batch.id);
    } catch (err) {
      showAlert(err.message, "danger");
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-search me-1"></i>Validate &amp; Preview Import';
    }
  });

  document.getElementById("btnCommitBatch").addEventListener("click", async () => {
    if (!currentBatchId || currentBatchStatus !== "PREVIEWED") return;
    if (!confirm(`Commit Opening Stock Batch #${currentBatchId}? Valid new items will be created and posted once.`)) return;
    try {
      const data = await request(`/api/opening-stock/batches/${currentBatchId}/commit/`, {
        method: "POST",
        json: { allow_partial: false },
      });
      const r = data.result;
      showAlert(
        `Batch #${currentBatchId} committed! Created ${r.created_items} items, posted ${r.opening_transactions_created} OPENING transactions, skipped ${r.skipped_existing} existing items.`,
        "success"
      );
      await loadBatches();
      await loadBatchDetail(currentBatchId);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("btnCancelBatch").addEventListener("click", async () => {
    if (!currentBatchId) return;
    try {
      await request(`/api/opening-stock/batches/${currentBatchId}/cancel/`, { method: "POST", json: {} });
      showAlert(`Batch #${currentBatchId} cancelled.`, "secondary");
      await loadBatches();
      await loadBatchDetail(currentBatchId);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("btnRefreshBatches").addEventListener("click", loadBatches);
  document.getElementById("pvSearch").addEventListener("input", () => currentBatchId && loadBatchDetail(currentBatchId));
  document.getElementById("pvActionFilter").addEventListener("change", () => currentBatchId && loadBatchDetail(currentBatchId));
  document.getElementById("pvWarningsOnly").addEventListener("change", () => currentBatchId && loadBatchDetail(currentBatchId));

  loadBatches();
})();
