/**
 * StockSense ERP - Future Django REST Framework API Service Layer
 * ---------------------------------------------------------------
 * This module prepares the frontend for future integration with:
 *   Frontend -> Django REST Framework API -> Django Business Logic -> PostgreSQL
 *
 * Currently, USE_MOCK_DATA is true and modules operate via StockSenseStore (localStorage).
 * When the Django backend is ready, set USE_MOCK_DATA = false and configure API_BASE_URL.
 */
(function (global) {
  'use strict';

  const API_CONFIG = {
    API_BASE_URL: 'http://localhost:8000/api/v1',
    USE_MOCK_DATA: true,
    TIMEOUT_MS: 15000
  };

  function getAuthHeaders() {
    const token = localStorage.getItem('stocksense_auth_token');
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async function request(endpoint, options = {}) {
    const url = `${API_CONFIG.API_BASE_URL}${endpoint}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          ...getAuthHeaders(),
          ...(options.headers || {})
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.detail || `API Error ${response.status}`);
      }
      return response.status === 204 ? null : await response.json();
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  }

  const StockSenseAPI = {
    config: API_CONFIG,

    // Auth & Users
    login: (credentials) => request('/auth/login/', { method: 'POST', body: JSON.stringify(credentials) }),
    logout: () => request('/auth/logout/', { method: 'POST' }),
    getUsers: () => request('/users/'),
    createUser: (data) => request('/users/', { method: 'POST', body: JSON.stringify(data) }),
    updateUser: (id, data) => request(`/users/${id}/`, { method: 'PATCH', body: JSON.stringify(data) }),

    // Item Master
    getItems: (params = '') => request(`/items/${params}`),
    createItem: (data) => request('/items/', { method: 'POST', body: JSON.stringify(data) }),
    updateItem: (id, data) => request(`/items/${id}/`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteItem: (id) => request(`/items/${id}/`, { method: 'DELETE' }),

    // Inventory & Transactions
    getTransactions: (params = '') => request(`/inventory/transactions/${params}`),
    recordStockIn: (data) => request('/inventory/stock-in/', { method: 'POST', body: JSON.stringify(data) }),
    recordStockOut: (data) => request('/inventory/stock-out/', { method: 'POST', body: JSON.stringify(data) }),
    recordTransfer: (data) => request('/inventory/transfer/', { method: 'POST', body: JSON.stringify(data) }),

    // Opening Stock (Future Pandas/OpenPyXL backend)
    uploadOpeningStock: (formData) => fetch(`${API_CONFIG.API_BASE_URL}/opening-stock/upload/`, {
      method: 'POST',
      body: formData
    }),
    approveOpeningStock: (batchId) => request(`/opening-stock/approve/${batchId}/`, { method: 'POST' }),

    // Warehouse & Locations
    getWarehouseSections: () => request('/warehouse/sections/'),
    getLocations: () => request('/warehouse/locations/'),
    createLocation: (data) => request('/warehouse/locations/', { method: 'POST', body: JSON.stringify(data) }),

    // Batches & FIFO
    getBatches: () => request('/batches/'),
    getFifoPreview: (itemId, qty) => request(`/batches/fifo-preview/?item=${itemId}&qty=${qty}`),

    // Procurement & Goods Receipt
    getSuppliers: () => request('/procurement/suppliers/'),
    createSupplier: (data) => request('/procurement/suppliers/', { method: 'POST', body: JSON.stringify(data) }),
    getRequisitions: () => request('/procurement/requisitions/'),
    createRequisition: (data) => request('/procurement/requisitions/', { method: 'POST', body: JSON.stringify(data) }),
    getPurchaseOrders: () => request('/procurement/purchase-orders/'),
    createPurchaseOrder: (data) => request('/procurement/purchase-orders/', { method: 'POST', body: JSON.stringify(data) }),
    getGoodsReceipts: () => request('/goods-receipt/'),
    confirmGoodsReceipt: (data) => request('/goods-receipt/', { method: 'POST', body: JSON.stringify(data) }),

    // Production
    getProductionOrders: () => request('/production/orders/'),
    createProductionOrder: (data) => request('/production/orders/', { method: 'POST', body: JSON.stringify(data) }),
    recordStageMovement: (orderId, data) => request(`/production/orders/${orderId}/stages/`, { method: 'POST', body: JSON.stringify(data) }),

    // QR/Barcode, Intelligence, Reports (Future Python QR/Barcode & ML libraries)
    generateQrCode: (payload) => request('/codes/qr/', { method: 'POST', body: JSON.stringify(payload) }),
    generateBarcode: (payload) => request('/codes/barcode/', { method: 'POST', body: JSON.stringify(payload) }),
    getDemandForecast: (params = '') => request(`/intelligence/forecast/${params}`),
    getReport: (reportKey, params = '') => request(`/reports/${reportKey}/${params}`)
  };

  global.StockSenseAPI = StockSenseAPI;
})(window);
