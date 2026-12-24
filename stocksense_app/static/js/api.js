/* Shared frontend helpers for StockSense Member 2 modules */
window.StockSenseAPI = (function () {
  function getCookie(name) {
    const parts = ("; " + document.cookie).split("; " + name + "=");
    if (parts.length === 2) return parts.pop().split(";").shift();
    return "";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showAlert(message, type = "info") {
    const host = document.getElementById("globalAlertHost");
    if (!host) return;
    const id = "alert-" + Date.now();
    host.innerHTML = `
      <div id="${id}" class="alert alert-${escapeHtml(type)} alert-dismissible fade show py-2 small shadow-sm" role="alert">
        ${escapeHtml(message)}
        <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
      </div>`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function formatNumber(n) {
    const num = Number(n ?? 0);
    if (Number.isNaN(num)) return "0";
    return num.toLocaleString("en-IN", { maximumFractionDigits: 3 });
  }

  function verificationBadge(status) {
    if (status === "VERIFIED") {
      return '<span class="badge rounded-pill badge-verified">Verified</span>';
    }
    if (status === "FLAGGED") {
      return '<span class="badge rounded-pill badge-flagged">Flagged</span>';
    }
    return '<span class="badge rounded-pill badge-pending">Pending Verification</span>';
  }

  async function request(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const method = (options.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      headers["X-CSRFToken"] = getCookie("csrftoken");
    }
    if (options.json !== undefined) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.json);
      delete options.json;
    }

    const res = await fetch(url, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data.detail ||
        Object.entries(data)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
          .join(" | ") ||
        `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  return { escapeHtml, showAlert, formatNumber, verificationBadge, request };
})();
