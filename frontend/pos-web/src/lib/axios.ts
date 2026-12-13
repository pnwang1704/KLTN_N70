import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:3000',
  timeout: 15000,
  headers: {
    'ngrok-skip-browser-warning': '69420',
  },
});

// Request Interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('pos_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response Interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl = String(error?.config?.url || '');
    const isKioskReq = reqUrl.includes('/payroll/kiosk') || reqUrl.includes('kioskToken=');
    if (error.response && error.response.status === 401 && !isKioskReq) {
      // Bắt lỗi 401 Unauthorized (Token hết hạn / Sai token) — không áp dụng cho Kiosk PIN
      localStorage.removeItem('pos_token');
      localStorage.removeItem('pos_user');
      // Bắn event để App.tsx bắt và re-render (hoặc reload trang)
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export default api;
