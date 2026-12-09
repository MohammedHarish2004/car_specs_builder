// Native fetch API client wrapper
const BASE_URL = '/api';

export async function apiRequest(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const token = localStorage.getItem('motospec_token') || localStorage.getItem('motospec_one_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config = {
    ...options,
    headers,
  };

  // If body is FormData (e.g. for Excel or image upload), remove Content-Type so browser sets boundary
  if (options.body instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  try {
    const res = await fetch(url, config);
    const contentType = res.headers.get('content-type');

    if (!res.ok) {
      let errorMsg = `HTTP ${res.status}: ${res.statusText}`;
      try {
        const errData = await res.json();
        if (errData?.error) errorMsg = errData.error;
      } catch (e) { }

      if (res.status === 401) {
        localStorage.removeItem('motospec_token');
        localStorage.removeItem('motospec_user');
        localStorage.removeItem('motospec_one_token');
        localStorage.removeItem('motospec_one_user');
        window.dispatchEvent(new Event('auth:unauthorized'));
      }
      throw new Error(errorMsg);
    }

    if (contentType && (
      contentType.includes('application/pdf') ||
      contentType.includes('spreadsheet') ||
      contentType.includes('excel') ||
      contentType.includes('octet-stream') ||
      contentType.includes('zip')
    )) {
      return res.blob();
    }

    const data = await res.json();
    return data;
  } catch (err) {
    console.error(`API Error on ${endpoint}:`, err);
    throw err;
  }
}

export const api = {
  // First-Time Installation Setup & Storage Configuration
  getSetupStatus: () => apiRequest('/setup/status'),
  browseFolder: () => apiRequest('/setup/browse-folder', { method: 'POST' }),
  initializeStorage: (data) => apiRequest('/setup/initialize', { method: 'POST', body: JSON.stringify(data) }),
  updateStorageLocations: (data) => apiRequest('/setup/update', { method: 'PUT', body: JSON.stringify(data) }),

  // Authentication & Users
  login: (credentials) => apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  getMe: () => apiRequest('/auth/me'),
  changePassword: (data) => apiRequest('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),
  getUsers: () => apiRequest('/users'),
  createUser: (data) => apiRequest('/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUserRole: (id, role) => apiRequest(`/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) }),
  resetUserPassword: (id, data) => apiRequest(`/users/${id}/reset-password`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteUser: (id) => apiRequest(`/users/${id}`, { method: 'DELETE' }),

  // Dashboard
  getStats: () => apiRequest('/dashboard/stats'),

  // Vehicles
  getVehicles: (params = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.append(key, String(val));
      }
    });
    const qs = searchParams.toString();
    return apiRequest(`/vehicles${qs ? `?${qs}` : ''}`);
  },
  getVehicleFilters: () => apiRequest('/vehicles/filters'),
  getVehicle: (id) => apiRequest(`/vehicles/${id}`),
  updateVehicle: (id, data) => apiRequest(`/vehicles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateCarDetails: (id, data) => apiRequest(`/vehicles/${id}/car-details`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteVehicle: (id) => apiRequest(`/vehicles/${id}`, { method: 'DELETE' }),
  deleteVehicleBulk: (ids) => apiRequest('/vehicles/bulk', { method: 'DELETE', body: JSON.stringify({ ids }) }),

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
  downloadExcelTemplate: () => apiRequest('/excel/template'),
  exportMatrixExcel: (vehicleIds) => apiRequest('/excel/export-matrix', {
    method: 'POST',
    body: JSON.stringify({ vehicleIds }),
  }),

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
  updateSpecificationItem: (id, data) => {
    return apiRequest(`/specifications/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  addSpecification: (data) => {
    return apiRequest('/specifications/add', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  getManualSpecOptions: () => apiRequest('/specifications/manual-options'),
  applyManualSpecOptions: (data) => {
    return apiRequest('/specifications/apply-manual', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  deleteSpecification: (id) => apiRequest(`/specifications/${id}`, {
    method: 'DELETE',
  }),
  deleteSpecificationsBulk: (ids) => apiRequest('/specifications/bulk', {
    method: 'DELETE',
    body: JSON.stringify({ ids }),
  }),
  compareVehiclesSpecs: (vehicleIds) => apiRequest(`/specifications/compare?vehicleIds=${vehicleIds.join(',')}`),
  saveCompareSpecs: (data) => apiRequest('/specifications/compare/save', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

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
  updateDictionaryBulk: (updates) => apiRequest('/dictionary/bulk-update', {
    method: 'PUT',
    body: JSON.stringify({ updates }),
  }),
  deleteDictionaryItem: (id) => apiRequest(`/dictionary/${id}`, {
    method: 'DELETE',
  }),
  deleteDictionaryBulk: (ids) => apiRequest('/dictionary/bulk', {
    method: 'DELETE',
    body: JSON.stringify({ ids }),
  }),
  deleteAllDictionary: () => apiRequest('/dictionary/all', {
    method: 'DELETE',
  }),
  syncDictionaryToSpecs: () => apiRequest('/dictionary/sync-to-specifications', {
    method: 'POST',
  }),

  // Vehicle Colour & Multi-Image Gallery Manager
  getColorVehicles: () => apiRequest('/colors/vehicles'),
  getVehicleColors: (vehicleId) => apiRequest(`/colors/vehicle/${vehicleId}`),
  createVehicleColor: (data) => apiRequest('/colors/create-color', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  renameVehicleColor: (colorId, data) => apiRequest(`/colors/rename-color/${colorId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteVehicleColor: (colorId) => apiRequest(`/colors/delete-color/${colorId}`, {
    method: 'DELETE',
  }),
  uploadColorImages: (formData) => apiRequest('/colors/upload-images', {
    method: 'POST',
    body: formData,
  }),
  deleteColorImage: (imageId) => apiRequest(`/colors/image/${imageId}`, {
    method: 'DELETE',
  }),
  reorderColorImages: (colorId, orders) => apiRequest('/colors/reorder-images', {
    method: 'PUT',
    body: JSON.stringify({ vehicle_color_id: colorId, orders }),
  }),
  reorderVehicleColors: (vehicleId, orders) => apiRequest('/colors/reorder-colors', {
    method: 'PUT',
    body: JSON.stringify({ vehicle_model_id: vehicleId, orders }),
  }),

  // Automotive PDF Generator
  getPdfVehicles: () => apiRequest('/pdf/vehicles'),
  getPdfVehicleOptions: (vehicleId) => apiRequest(`/pdf/vehicle/${vehicleId}`),
  generatePdf: (data) => apiRequest('/pdf/generate', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // System Health & Settings
  getHealth: () => apiRequest('/health'),
  getSystemStats: () => apiRequest('/backup/stats'),
  optimizeDatabase: () => apiRequest('/backup/optimize', { method: 'POST' }),

  // Auto Backup & Daily Tracking
  getAutoBackupStatus: () => apiRequest('/backup/auto-status'),
  setAutoBackupFolder: (folderPath) => apiRequest('/backup/set-folder', {
    method: 'POST',
    body: JSON.stringify({ folderPath }),
  }),
  syncAutoBackupNow: () => apiRequest('/backup/sync-now', {
    method: 'POST',
  }),
  getAutoBackupHistory: () => apiRequest('/backup/history'),
};
