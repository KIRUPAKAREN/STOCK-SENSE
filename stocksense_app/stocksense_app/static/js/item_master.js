/* Common Item Master — 4 Categories, Search, Filter, Register & Edit */
(function () {
  const { escapeHtml, showAlert, formatNumber, verificationBadge, request } = window.StockSenseAPI;
  let activeCategory = "";
  let currentPage = 1;
  let cachedItems = {};
  const editModal = new bootstrap.Modal(document.getElementById("editItemModal"));
  const regModal = new bootstrap.Modal(document.getElementById("registerItemModal"));

  function formatUomTotals(obj) {
    const entries = Object.entries(obj || {});
    if (!entries.length) return '<span class="text-muted small">No stock records</span>';
    return entries
      .map(([u, val]) => `<span class="badge bg-light text-dark border me-1 mb-1">${formatNumber(val)} ${escapeHtml(u)}</span>`)
      .join("");
  }

  async function loadCategories() {
    const host = document.getElementById("categorySummaryCards");
    try {
      const data = await request("/api/inventory/categories/");
      host.innerHTML = data.categories
        .map(
          (c) => `
        <div class="col-sm-6 col-xl-3">
          <div class="ss-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-start mb-1">
              <div class="ss-stat-label">${escapeHtml(c.label)}</div>
              <span class="badge bg-light text-dark border">${c.item_count} items</span>
            </div>
            <div class="mt-2">${formatUomTotals(c.current_stock_by_uom)}</div>
            <div class="small text-muted mt-2">
              Est. ${formatNumber(c.estimated_current_weight_kg)} kg •
              ${c.flagged_count ? `<span class="text-danger">${c.flagged_count} flagged</span>` : "0 flagged"}
            </div>
          </div>
        </div>`
        )
        .join("");
    } catch (err) {
      showAlert(err.message, "danger");
    }
  }

  async function loadFilterOptions() {
    try {
      const data = await request("/api/inventory/filter-options/");
      const fill = (id, vals, placeholder) => {
        const sel = document.getElementById(id);
        sel.innerHTML = `<option value="">${placeholder}</option>` +
          vals.map((v) => {
            const code = typeof v === "object" ? v.code : v;
            const label = typeof v === "object" ? v.label : v;
            return `<option value="${escapeHtml(code)}">${escapeHtml(label)}</option>`;
          }).join("");
      };
      fill("imSubCategory", data.sub_categories, "All Sub-Categories");
      fill("imUom", data.uoms, "All UOMs");
      fill("imStage", data.semi_finished_stages, "All SF Stages");
      fill("imRack", data.racks, "All Racks");
    } catch (_) {}
  }

  async function loadItems(page = 1) {
    currentPage = page;
    const params = new URLSearchParams({ page: String(page) });
    const search = document.getElementById("imSearch").value.trim();
    if (activeCategory) params.set("category", activeCategory);
    if (search) params.set("search", search);
    for (const [id, key] of [
      ["imSubCategory", "sub_category"],
      ["imUom", "uom"],
      ["imStage", "semi_finished_stage"],
      ["imVerification", "verification_status"],
      ["imRack", "rack"],
      ["imSample", "is_sample_data"],
    ]) {
      const v = document.getElementById(id).value;
      if (v) params.set(key, v);
    }

    const tbody = document.getElementById("itemsTableBody");
    try {
      const data = await request(`/api/inventory/items/?${params.toString()}`);
      const rows = data.results || [];
      cachedItems = {};
      rows.forEach((it) => (cachedItems[it.id] = it));

      document.getElementById("imResultMeta").textContent = `${data.count} item(s) found`;
      document.getElementById("imPrevPage").disabled = !data.previous;
      document.getElementById("imNextPage").disabled = !data.next;
      const totalPages = Math.max(1, Math.ceil((data.count || 0) / 25));
      document.getElementById("imPageInfo").textContent = `Page ${currentPage} of ${totalPages}`;

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">No matching items found.</td></tr>';
        return;
      }

      tbody.innerHTML = rows
        .map(
          (it) => `
        <tr>
          <td class="ss-mono fw-semibold">${escapeHtml(it.material_code)}</td>
          <td>
            <div class="fw-semibold">${escapeHtml(it.name)}</div>
            <div class="small text-muted">
              ${escapeHtml(it.colour_theme || "")}
              ${it.is_sample_data ? '<span class="badge badge-sample ms-1">Sample Data</span>' : ""}
            </div>
          </td>
          <td>
            <div>${escapeHtml(it.category_label)}</div>
            <div class="small text-muted">${escapeHtml(it.sub_category || "—")}</div>
          </td>
          <td>
            <div>${escapeHtml(it.semi_finished_stage || "—")}</div>
            <div class="small text-muted">${escapeHtml(it.size || "")}</div>
          </td>
          <td>${formatNumber(it.opening_stock_qty)} ${escapeHtml(it.uom)}</td>
          <td class="fw-bold">${formatNumber(it.current_stock_qty)} ${escapeHtml(it.uom)}</td>
          <td class="ss-mono small">
            <div>${escapeHtml(it.bin_location || "—")}</div>
            <div class="text-muted">${escapeHtml(it.rack || "")} ${escapeHtml(it.shelf || "")}</div>
          </td>
          <td class="small">
            <div>Batch: <span class="text-muted">${escapeHtml(it.batch_display)}</span></div>
            <div>Date: <span class="text-muted">${escapeHtml(it.receipt_date_display)}</span></div>
          </td>
          <td>${verificationBadge(it.verification_status)}</td>
          <td>
            <button class="btn btn-sm btn-outline-primary py-0 px-2" data-edit-id="${it.id}">Edit</button>
          </td>
        </tr>`
        )
        .join("");

      tbody.querySelectorAll("[data-edit-id]").forEach((btn) => {
        btn.addEventListener("click", () => openEdit(btn.dataset.editId));
      });
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function openEdit(id) {
    const it = cachedItems[id];
    if (!it) return;
    document.getElementById("editItemId").value = it.id;
    document.getElementById("editItemCodeLabel").textContent = it.material_code;
    document.getElementById("editItemBalanceInfo").textContent =
      `Opening: ${formatNumber(it.opening_stock_qty)} ${it.uom}, Current: ${formatNumber(it.current_stock_qty)} ${it.uom}`;
    document.getElementById("editName").value = it.name;
    document.getElementById("editVerificationStatus").value = it.verification_status;
    document.getElementById("editSize").value = it.size || "";
    document.getElementById("editColour").value = it.colour_theme || "";
    document.getElementById("editReorder").value = it.reorder_level || 0;
    document.getElementById("editRack").value = it.rack || "";
    document.getElementById("editShelf").value = it.shelf || "";
    document.getElementById("editBin").value = it.bin_location || "";
    document.getElementById("editBatch").value = it.batch_number || "";
    document.getElementById("editReceiptDate").value = it.receipt_date || "";
    document.getElementById("editVerNotes").value = it.verification_notes || "";
    editModal.show();
  }

  document.getElementById("registerItemForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const payload = {
      material_code: form.material_code.value,
      name: form.name.value,
      category: form.category.value,
      sub_category: form.sub_category.value,
      uom: form.uom.value,
      size: form.size.value,
      colour_theme: form.colour_theme.value,
      semi_finished_stage: form.semi_finished_stage.value,
      roller_family: form.roller_family.value,
      roller_sku: form.roller_sku.value,
      approx_unit_weight_kg: form.approx_unit_weight_kg.value || null,
      rack: form.rack.value,
      shelf: form.shelf.value,
      bin_location: form.bin_location.value,
      reorder_level: form.reorder_level.value || 0,
      is_sample_data: form.is_sample_data.checked,
    };
    try {
      const created = await request("/api/inventory/items/", { method: "POST", json: payload });
      regModal.hide();
      form.reset();
      showAlert(`Registered item ${created.material_code} (${created.name}). Initial stock is 0 until posted via Stock Transactions.`, "success");
      await Promise.all([loadCategories(), loadFilterOptions(), loadItems(1)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.getElementById("editItemForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("editItemId").value;
    const payload = {
      name: document.getElementById("editName").value,
      verification_status: document.getElementById("editVerificationStatus").value,
      size: document.getElementById("editSize").value,
      colour_theme: document.getElementById("editColour").value,
      reorder_level: document.getElementById("editReorder").value || 0,
      rack: document.getElementById("editRack").value,
      shelf: document.getElementById("editShelf").value,
      bin_location: document.getElementById("editBin").value,
      batch_number: document.getElementById("editBatch").value,
      receipt_date: document.getElementById("editReceiptDate").value || null,
      verification_notes: document.getElementById("editVerNotes").value,
    };
    try {
      const updated = await request(`/api/inventory/items/${id}/`, { method: "PATCH", json: payload });
      editModal.hide();
      showAlert(`Updated ${updated.material_code}.`, "success");
      await Promise.all([loadCategories(), loadItems(currentPage)]);
    } catch (err) {
      showAlert(err.message, "danger");
    }
  });

  document.querySelectorAll("#categoryTabs .ss-cat-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#categoryTabs .ss-cat-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.cat;
      loadItems(1);
    });
  });

  document.getElementById("imSearch").addEventListener("input", () => loadItems(1));
  ["imSubCategory", "imUom", "imStage", "imVerification", "imRack", "imSample"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => loadItems(1));
  });
  document.getElementById("imResetFilters").addEventListener("click", () => {
    document.getElementById("imSearch").value = "";
    ["imSubCategory", "imUom", "imStage", "imVerification", "imRack", "imSample"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    loadItems(1);
  });
  document.getElementById("imPrevPage").addEventListener("click", () => currentPage > 1 && loadItems(currentPage - 1));
  document.getElementById("imNextPage").addEventListener("click", () => loadItems(currentPage + 1));

  Promise.all([loadCategories(), loadFilterOptions(), loadItems(1)]);
})();
