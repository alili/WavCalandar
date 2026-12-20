import Taro from '@tarojs/taro';

const TOKEN_KEY = 'wavcalandar_miniapp_token';
const USER_KEY = 'wavcalandar_miniapp_user';

export function getToken(): string {
  return Taro.getStorageSync(TOKEN_KEY) || '';
}

export function getStoredUser(): any {
  return Taro.getStorageSync(USER_KEY) || null;
}

export function saveAuth(token: string, user: any): void {
  Taro.setStorageSync(TOKEN_KEY, token);
  Taro.setStorageSync(USER_KEY, user);
}

export function clearAuth(): void {
  Taro.removeStorageSync(TOKEN_KEY);
  Taro.removeStorageSync(USER_KEY);
}

export async function request<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; data?: any } = {},
): Promise<T> {
  const token = getToken();
  const baseUrl = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : 'http://localhost:3001';
  const res = await Taro.request({
    url: `${baseUrl}${path}`,
    method: options.method || 'GET',
    data: options.data,
    header: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (res.statusCode === 401) {
    clearAuth();
    throw new Error('请先登录');
  }
  if (res.statusCode >= 400) {
    const errMsg = (res.data as any)?.error || `请求失败 (${res.statusCode})`;
    throw new Error(errMsg);
  }
  return res.data as T;
}

/**
 * 微信登录（支持在 H5 / 开发工具中自动使用演示账号登录）
 */
export async function ensureLogin(devOpenId?: string): Promise<any> {
  if (!devOpenId && getToken()) {
    try {
      const me = await request<{ user: any }>('/api/miniapp/auth/me');
      saveAuth(getToken(), me.user);
      return me.user;
    } catch {
      clearAuth();
    }
  }

  let code = 'dev_wx_user';
  if (process.env.TARO_ENV === 'weapp') {
    try {
      const loginRes = await Taro.login();
      if (loginRes.code) code = loginRes.code;
    } catch {
      // 忽略微信开发者工具未登录态，回退开发态
    }
  }

  const res = await request<{ token: string; user: any }>('/api/miniapp/auth/wx-login', {
    method: 'POST',
    data: devOpenId ? { devOpenId } : { code, devOpenId: 'dev_user_xiaosheng' },
  });
  saveAuth(res.token, res.user);
  return res.user;
}
