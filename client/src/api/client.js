// Native fetch API client wrapper
const BASE_URL = '/api';

export async function apiRequest(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  };

  // If body is FormData (e.g. for Excel or image upload), remove Content-Type so browser sets boundary
  if (options.body instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  try {
    const res = await fetch(url, config);
    const contentType = res.headers.get('content-type');

    if (contentType && contentType.includes('application/pdf')) {
      return res.blob();
    }

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}: ${res.statusText}`);
    }
    return data;
  } catch (err) {
    console.error(`API Error on ${endpoint}:`, err);
    throw err;
  }
}

export const api = {
  // Dashboard
  getStats: () => apiRequest('/dashboard/stats'),

  // Vehicles
  getVehicles: (params = {}) => {
    const searchParams = new URLSearchParams();
    if (params.search) searchParams.append('search', params.search);
    if (params.modelYear) searchParams.append('modelYear', params.modelYear);
    if (params.modelCode) searchParams.append('modelCode', params.modelCode);
    const qs = searchParams.toString();
    return apiRequest(`/vehicles${qs ? `?${qs}` : ''}`);
  },
  getVehicleFilters: () => apiRequest('/vehicles/filters'),
  getVehicle: (id) => apiRequest(`/vehicles/${id}`),
  updateVehicle: (id, data) => apiRequest(`/vehicles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteVehicle: (id) => apiRequest(`/vehicles/${id}`, { method: 'DELETE' }),

  // Excel Import & History
  previewExcel: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest('/excel/preview', { method: 'POST', body: formData });
  },
  validateExcel: (file, sheetName, mapping) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('sheetName', sheetName);
    formData.append('mapping', JSON.stringify(mapping));
    return apiRequest('/excel/validate', { method: 'POST', body: formData });
  },
  importExcel: (file, sheetName, mapping) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('sheetName', sheetName);
    formData.append('mapping', JSON.stringify(mapping));
    return apiRequest('/excel/import', { method: 'POST', body: formData });
  },
  getImportHistory: () => apiRequest('/excel/history'),
  deleteImportHistory: (id) => apiRequest(`/excel/history/${id}`, { method: 'DELETE' }),
  clearImportHistory: () => apiRequest('/excel/history', { method: 'DELETE' }),

  // Model Specification Master (MSM)
  getSpecFilters: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/specifications/filters${qs ? `?${qs}` : ''}`);
  },
  getSpecifications: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/specifications${qs ? `?${qs}` : ''}`);
  },
  saveSpecifications: (data) => {
    return apiRequest('/specifications/save', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Specification Dictionary Engine
  getDictionary: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/dictionary${qs ? `?${qs}` : ''}`);
  },
  getDictionaryFilters: () => apiRequest('/dictionary/filters'),
  addDictionaryItem: (data) => apiRequest('/dictionary', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateDictionaryItem: (id, data) => apiRequest(`/dictionary/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteDictionaryItem: (id) => apiRequest(`/dictionary/${id}`, {
    method: 'DELETE',
  }),
  syncDictionaryToSpecs: () => apiRequest('/dictionary/sync-to-specifications', {
    method: 'POST',
  }),

  // System Health
  getHealth: () => apiRequest('/health'),
};
