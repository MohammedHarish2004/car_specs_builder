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

  // System Health
  getHealth: () => apiRequest('/health'),
};
