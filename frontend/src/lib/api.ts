import axios, { AxiosError } from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

// Attach token from localStorage
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('eims_access_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{ resolve: (v: any) => void; reject: (e: any) => void }> = [];

function processQueue(error: any, token?: string) {
  failedQueue.forEach(({ resolve, reject }) => (error ? reject(error) : resolve(token)));
  failedQueue = [];
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as any;

    if (error.response?.status === 401 && !original._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => failedQueue.push({ resolve, reject }))
          .then((token) => {
            original.headers.Authorization = `Bearer ${token}`;
            return api(original);
          });
      }

      original._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('eims_refresh_token');
      if (!refreshToken) {
        window.location.href = '/login';
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post('/api/auth/refresh', { refreshToken });
        const { accessToken, refreshToken: newRefresh } = data.data;
        localStorage.setItem('eims_access_token', accessToken);
        localStorage.setItem('eims_refresh_token', newRefresh);
        processQueue(null, accessToken);
        original.headers.Authorization = `Bearer ${accessToken}`;
        return api(original);
      } catch (refreshError) {
        processQueue(refreshError);
        localStorage.removeItem('eims_access_token');
        localStorage.removeItem('eims_refresh_token');
        window.location.href = '/login';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;

// Unauthenticated axios instance for public endpoints (wall display, kiosk)
export const publicApi = axios.create({
  baseURL: '/api/public',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

// Public API helpers (no auth required)
export const publicDisplayApi = {
  getLive:     () => publicApi.get('/live'),
  getIncidents: (limit = 20) => publicApi.get('/incidents', { params: { limit } }),
  getSummary:  () => publicApi.get('/summary'),
};

// API helpers
export const authApi = {
  login: (email: string, password: string) => api.post('/auth/login', { email, password }),
  logout: (refreshToken: string) => api.post('/auth/logout', { refreshToken }),
  me: () => api.get('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.put('/auth/change-password', { currentPassword, newPassword }),
};

export const resourcesApi = {
  getAll: (params?: any) => api.get('/resources', { params }),
  getById: (id: string) => api.get(`/resources/${id}`),
  getHistory: (id: string, params?: any) => api.get(`/resources/${id}/history`, { params }),
  getDashboardStats: () => api.get('/resources/dashboard/stats'),
  createWebService: (data: any) => api.post('/resources/web-service', data),
  createDatabase: (data: any) => api.post('/resources/database', data),
  createNetwork: (data: any) => api.post('/resources/network', data),
  update: (id: string, data: any) => api.put(`/resources/${id}`, data),
  delete: (id: string) => api.delete(`/resources/${id}`),
};

export const monitoringApi = {
  getLive: () => api.get('/monitoring/live'),
  getEngineStatus: () => api.get('/monitoring/status'),
  getAnalytics: (period?: string) => api.get('/monitoring/analytics', { params: { period } }),
  triggerCheck: (id: string) => api.post(`/monitoring/check/${id}`),
  testDatabase: (data: any) => api.post('/monitoring/test/database', data),
  testService: (data: any) => api.post('/monitoring/test/service', data),
  testNetwork: (data: any) => api.post('/monitoring/test/network', data),
};

export const incidentsApi = {
  getAll: (params?: any) => api.get('/incidents', { params }),
  getById: (id: string) => api.get(`/incidents/${id}`),
  getStats: () => api.get('/incidents/stats'),
  acknowledge: (id: string) => api.post(`/incidents/${id}/acknowledge`),
  updateStatus: (id: string, data: any) => api.put(`/incidents/${id}/status`, data),
  addNote: (id: string, note: string) => api.post(`/incidents/${id}/notes`, { note }),
};

export const usersApi = {
  getAll: (params?: any) => api.get('/users', { params }),
  getById: (id: string) => api.get(`/users/${id}`),
  create: (data: any) => api.post('/users', data),
  update: (id: string, data: any) => api.put(`/users/${id}`, data),
  delete: (id: string) => api.delete(`/users/${id}`),
  resetPassword: (id: string, newPassword: string) => api.post(`/users/${id}/reset-password`, { newPassword }),
  getRoles: () => api.get('/users/roles'),
};

export const notificationsApi = {
  getEmailConfig: () => api.get('/notifications/email-config'),
  saveEmailConfig: (data: any) => api.post('/notifications/email-config', data),
  testEmail: (data: any) => api.post('/notifications/test-email', data),
  getLogs: (params?: any) => api.get('/notifications/logs', { params }),
};

export const auditApi = {
  getLogs: (params?: any) => api.get('/audit', { params }),
  getStats: () => api.get('/audit/stats'),
};

export const reportsApi = {
  getAvailability: (params?: any) => api.get('/reports/availability', { params }),
  getIncidents: (params?: any) => api.get('/reports/incidents', { params }),
  getSummary: () => api.get('/reports/summary'),
};

export const teamsApi = {
  getAll: () => api.get('/teams'),
  getById: (id: string) => api.get(`/teams/${id}`),
  create: (data: any) => api.post('/teams', data),
  update: (id: string, data: any) => api.put(`/teams/${id}`, data),
  delete: (id: string) => api.delete(`/teams/${id}`),
  addMember: (teamId: string, data: any) => api.post(`/teams/${teamId}/members`, data),
  updateMember: (teamId: string, userId: string, data: any) => api.put(`/teams/${teamId}/members/${userId}`, data),
  removeMember: (teamId: string, userId: string) => api.delete(`/teams/${teamId}/members/${userId}`),
};

export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data: any) => api.put('/settings', data),
  getBranding: () => api.get('/settings/branding'),
  saveBranding: (data: { appTitle?: string; logoUrl?: string }) => api.put('/settings/branding', data),
  getMaintenanceWindows: () => api.get('/settings/maintenance-windows'),
  createMaintenanceWindow: (data: any) => api.post('/settings/maintenance-windows', data),
  deleteMaintenanceWindow: (id: string) => api.delete(`/settings/maintenance-windows/${id}`),
  // Database connection
  getDatabaseConnection: () => api.get('/settings/database-connection'),
  saveDatabaseConnection: (data: any) => api.put('/settings/database-connection', data),
  testDatabaseConnection: (data: any) => api.post('/settings/database-connection/test', data),
  // SMTP
  getSmtp: () => api.get('/settings/smtp'),
  saveSmtp: (data: any) => api.put('/settings/smtp', data),
  testSmtp: (data: any) => api.post('/settings/smtp/test', data),
};
