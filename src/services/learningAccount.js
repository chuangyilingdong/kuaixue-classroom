import { previewAccount, readAccount, parseGrantList } from '../data/account.js';

const apiBase = (import.meta.env?.VITE_KUAIXUE_API_BASE_URL || '').replace(/\/+$/, '');
export const offlinePreview = !apiBase;

export const localWorkshop = offlinePreview && globalThis.location?.protocol === 'file:' && globalThis.kuaixueDesktop?.workshop;

function cacheStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
function readCachedAccount(key) {
  const storage = cacheStorage();
  if (!storage) return null;
  try {
    const value = JSON.parse(storage.getItem(key));
    if (!value || typeof value !== 'object' || !Array.isArray(value.entitlements)) return null;
    return value;
  } catch { return null; }
}
function writeCachedAccount(key, account) {
  const storage = cacheStorage();
  if (!storage) return;
  try { storage.setItem(key, JSON.stringify(account)); } catch {}
}

export async function loadLearningAccount({ base = apiBase, signal, fetchImpl = fetch } = {}) {
  if (!base && localWorkshop) return localWorkshop.account();
  if (!base) return { ...previewAccount(), demo: true };
  const cacheKey = `kuaixue-account-v1:${base}`;
  try {
    // The session cookie is established by the agreed login handoff in staging.
    const options = { credentials: 'include', cache: 'no-store', signal, redirect: 'error' };
    let response = await fetchImpl(`${base}/api/v1/me`, options);
    let entitlementsOnly = false;
    if (response.status === 502) {
      const problem = await response.json().catch(() => null);
      if (problem?.error?.code === 'WALLET_UNAVAILABLE') {
        response = await fetchImpl(`${base}/api/v1/me/entitlements`, options);
        entitlementsOnly = true;
      }
    }
    if (response.status === 401) throw Object.assign(new Error('需要有效的快学登录会话，请完成平台授权后重试。'), { status: 401 });
    if (!response.ok) throw new Error('账户服务暂不可用，请稍后重试。');
    const { data } = await response.json();
    if (!data || !Array.isArray(data.entitlements)) throw new Error('账户数据格式异常。');
    if (entitlementsOnly) {
      const account = { user: null, points: null, entitlements: parseGrantList(data.entitlements), demo: false };
      writeCachedAccount(cacheKey, account);
      return account;
    }
    let avatar=data.user?.avatar||data.user?.avatarUrl;
    if(typeof avatar==='string'&&avatar.startsWith('/')&&!avatar.startsWith('//')){
      try{avatar=new URL(avatar,base).href;}catch{avatar='';}
    }
    const account = { ...readAccount({ id: data.user?.id, username: data.user?.name, avatar }, { total: data.points }, data.entitlements.map(g => ({ ...g, userId: data.user?.id }))), demo: false };
    writeCachedAccount(cacheKey, account);
    return account;
  } catch (error) {
    if (error?.status === 401 || error?.name === 'AbortError' || signal?.aborted) throw error;
    const cached = readCachedAccount(cacheKey);
    if (cached) return { ...cached, offline: true, error: '网络不可用，当前显示上次同步的账户信息。' };
    throw error;
  }
}
