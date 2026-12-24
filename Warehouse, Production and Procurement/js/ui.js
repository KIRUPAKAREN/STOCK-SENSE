/* Shared UI helpers: escaping, formatting, badges, toast, modal, and slide-over drawer */
window.StockSense = window.StockSense || {};

StockSense.UI = (function () {
  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(n) {
    const num = Number(n) || 0;
    return Number.isInteger(num) ? num.toLocaleString() : num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  function fmtCurrency(n) {
    const sym = StockSense.Store.getState().meta.currencySymbol || '$';
    return `${sym}${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function fmtDate(isoOrYmd) {
    if (!isoOrYmd) return '—';
    const d = new Date(isoOrYmd.length === 10 ? isoOrYmd + 'T00:00:00' : isoOrYmd);
    if (Number.isNaN(d.getTime())) return isoOrYmd;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function sectionBadge(sectionId) {
    const sec = StockSense.Store.getSection(sectionId);
    if (!sec) return `<span class="badge badge-neutral">${esc(sectionId)}</span>`;
    return `<span class="badge ${esc(sec.badgeClass)}">${esc(sec.name)}</span>`;
  }

  function movementBadge(type, storageEvent) {
    const map = {
      GOODS_RECEIPT: { label: 'Goods Receipt', cls: 'badge-green' },
      TRANSFER: { label: 'Stock Transfer', cls: 'badge-blue' },
      PROD_CONSUME: { label: 'Prod. Consumption', cls: 'badge-amber' },
      PROD_OUTPUT_STORED: { label: 'Stored Prod. Output', cls: 'badge-purple' },
      STAGE_HANDOFF: { label: 'Direct Stage Handoff', cls: 'badge-handoff' }
    };
    const m = map[type] || { label: type, cls: 'badge-neutral' };
    const extra = storageEvent === false ? ' <span class="text-xs text-muted">(no storage)</span>' : '';
    return `<span class="badge ${m.cls}">${esc(m.label)}</span>${extra}`;
  }

  function poStatusBadge(status) {
    const map = {
      DRAFT: { label: 'Draft', cls: 'badge-neutral' },
      ORDERED: { label: 'Ordered', cls: 'badge-blue' },
      PARTIALLY_RECEIVED: { label: 'Partially Received', cls: 'badge-amber' },
      RECEIVED: { label: 'Received', cls: 'badge-green' },
      CANCELLED: { label: 'Cancelled', cls: 'badge-red' }
    };
    const m = map[status] || { label: status, cls: 'badge-neutral' };
    return `<span class="badge ${m.cls}">${esc(m.label)}</span>`;
  }

  function prodStatusBadge(status) {
    const map = {
      PLANNED: { label: 'Planned', cls: 'badge-neutral' },
      READY: { label: 'Ready (WIP In)', cls: 'badge-handoff' },
      IN_PROGRESS: { label: 'In Progress', cls: 'badge-blue' },
      COMPLETED: { label: 'Completed', cls: 'badge-green' },
      SKIPPED: { label: 'Skipped', cls: 'badge-neutral' },
      CANCELLED: { label: 'Cancelled', cls: 'badge-red' }
    };
    const m = map[status] || { label: status, cls: 'badge-neutral' };
    return `<span class="badge ${m.cls}">${esc(m.label)}</span>`;
  }

  function priorityBadge(priority) {
    const map = {
      HIGH: 'badge-red',
      NORMAL: 'badge-neutral',
      LOW: 'badge-blue'
    };
    return `<span class="badge ${map[priority] || 'badge-neutral'}">${esc(priority || 'NORMAL')}</span>`;
  }

  function toast(message, kind = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `<span>${esc(message)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 0.2s, transform 0.2s';
      setTimeout(() => el.remove(), 220);
    }, 3600);
  }

  /* Modal Controller */
  function openModal({ title, subtitle, bodyHTML, footerHTML, wide = false, onMount }) {
    const backdrop = document.getElementById('modal-backdrop');
    const dialog = document.getElementById('modal-dialog');
    const titleEl = document.getElementById('modal-title');
    const subEl = document.getElementById('modal-subtitle');
    const bodyEl = document.getElementById('modal-body');
    const footerEl = document.getElementById('modal-footer');

    dialog.classList.toggle('wide', !!wide);
    titleEl.textContent = title || '';
    if (subtitle) {
      subEl.textContent = subtitle;
      subEl.classList.remove('hidden');
    } else {
      subEl.classList.add('hidden');
    }
    bodyEl.innerHTML = bodyHTML || '';
    if (footerHTML) {
      footerEl.innerHTML = footerHTML;
      footerEl.classList.remove('hidden');
    } else {
      footerEl.innerHTML = '';
      footerEl.classList.add('hidden');
    }
    backdrop.classList.remove('hidden');
    if (typeof onMount === 'function') {
      onMount(bodyEl, footerEl);
    }
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  /* Drawer Controller */
  function openDrawer({ title, subtitle, bodyHTML, footerHTML, onMount }) {
    const backdrop = document.getElementById('drawer-backdrop');
    const titleEl = document.getElementById('drawer-title');
    const subEl = document.getElementById('drawer-subtitle');
    const bodyEl = document.getElementById('drawer-body');
    const footerEl = document.getElementById('drawer-footer');

    titleEl.textContent = title || '';
    if (subtitle) {
      subEl.textContent = subtitle;
      subEl.classList.remove('hidden');
    } else {
      subEl.classList.add('hidden');
    }
    bodyEl.innerHTML = bodyHTML || '';
    if (footerHTML) {
      footerEl.innerHTML = footerHTML;
      footerEl.classList.remove('hidden');
    } else {
      footerEl.innerHTML = '';
      footerEl.classList.add('hidden');
    }
    backdrop.classList.remove('hidden');
    if (typeof onMount === 'function') {
      onMount(bodyEl, footerEl);
    }
  }

  function closeDrawer() {
    document.getElementById('drawer-backdrop').classList.add('hidden');
  }

  function locationOptionsHTML(selectedId, preferredSectionId) {
    const state = StockSense.Store.getState();
    const groups = state.sections.map(sec => {
      const locs = state.locations.filter(l => l.sectionId === sec.id);
      if (!locs.length) return '';
      const opts = locs.map(l => {
        const occ = StockSense.Store.getLocationTotalQty(l.id);
        const sel = l.id === selectedId ? 'selected' : '';
        return `<option value="${esc(l.id)}" ${sel}>${esc(l.code)} — ${esc(l.rack)} / ${esc(l.shelf)} (${occ}/${l.capacity})</option>`;
      }).join('');
      return `<optgroup label="${esc(sec.name)} (${esc(sec.code)})">${opts}</optgroup>`;
    });
    if (preferredSectionId) {
      const idx = state.sections.findIndex(s => s.id === preferredSectionId);
      if (idx > 0) {
        const [pref] = groups.splice(idx, 1);
        groups.unshift(pref);
      }
    }
    return `<option value="">Select storage location…</option>${groups.join('')}`;
  }

  return {
    esc,
    fmtNum,
    fmtCurrency,
    fmtDateTime,
    fmtDate,
    sectionBadge,
    movementBadge,
    poStatusBadge,
    prodStatusBadge,
    priorityBadge,
    toast,
    openModal,
    closeModal,
    openDrawer,
    closeDrawer,
    locationOptionsHTML
  };
})();
