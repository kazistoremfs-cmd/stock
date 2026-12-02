import { InventoryItem, TransactionLog } from '../types/inventory';

const REQUEST_TIMEOUT_MS = 15000;

export interface PingResult {
  ok: boolean;
  message: string;
  sheetName?: string;
  itemCount?: number;
  logCount?: number;
  serverTime?: string;
}

export interface PullResult {
  ok: boolean;
  items: InventoryItem[];
  logs: TransactionLog[];
  serverTime?: string;
}

export interface PushResult {
  ok: boolean;
  syncedItems: number;
  syncedLogs: number;
  serverTime?: string;
}

export function validateAppsScriptUrl(rawUrl: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = rawUrl.trim();
  if (!cleaned) {
    return {
      valid: false,
      cleaned: '',
      error: 'Web App URL ফাঁকা রাখা যাবে না / URL cannot be empty.',
    };
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        cleaned,
        error: 'অবশ্যই HTTPS URL হতে হবে / URL must start with https://',
      };
    }
    const isGoogleScript =
      parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com';
    if (!isGoogleScript) {
      return {
        valid: false,
        cleaned,
        error:
          'সঠিক Google Apps Script Web App URL দিন (script.google.com/macros/s/.../exec)।',
      };
    }
    return { valid: true, cleaned };
  } catch {
    return {
      valid: false,
      cleaned,
      error: 'URL ফরম্যাট সঠিক নয় / Invalid URL format.',
    };
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      redirect: 'follow',
      signal: controller.signal,
    });
    return response;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        `রিকোয়েস্ট টাইমআউট (${Math.round(timeoutMs / 1000)}s) — Google Sheet থেকে সাড়া মেলেনি।`
      );
    }
    if (err instanceof TypeError) {
      throw new Error(
        'নেটওয়ার্ক বা CORS ত্রুটি — ইন্টারনেট সংযোগ ও Apps Script ডিপ্লয়মেন্ট ("Who has access: Anyone") যাচাই করুন।'
      );
    }
    throw err instanceof Error ? err : new Error('অজানা নেটওয়ার্ক ত্রুটি / Unknown network error');
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`সার্ভার ত্রুটি (HTTP ${response.status}) — Web App URL যাচাই করুন।`);
  }
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    // Google Apps Script often returns an HTML sign-in page if access is not set to "Anyone"
    if (text.includes('<!DOCTYPE html>') || text.includes('<html')) {
      throw new Error(
        'Apps Script থেকে JSON এর বদলে HTML পেজ এসেছে। Deploy > Manage deployments এ গিয়ে "Who has access: Anyone" সেট করুন।'
      );
    }
    throw new Error('সার্ভার থেকে অবৈধ JSON রেসপন্স এসেছে / Invalid JSON response.');
  }
}

export async function pingSheetsConnection(webAppUrl: string): Promise<PingResult> {
  const check = validateAppsScriptUrl(webAppUrl);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const separator = check.cleaned.includes('?') ? '&' : '?';
  const url = `${check.cleaned}${separator}action=ping&_ts=${Date.now()}`;
  const response = await fetchWithTimeout(url, { method: 'GET' });
  const data = await parseJsonResponse<PingResult & { error?: string }>(response);

  if (!data.ok) {
    throw new Error(data.error || 'কানেকশন টেস্ট ব্যর্থ হয়েছে / Connection test failed.');
  }
  return data;
}

export async function pullFromSheets(webAppUrl: string): Promise<PullResult> {
  const check = validateAppsScriptUrl(webAppUrl);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const separator = check.cleaned.includes('?') ? '&' : '?';
  const url = `${check.cleaned}${separator}action=getAll&_ts=${Date.now()}`;
  const response = await fetchWithTimeout(url, { method: 'GET' });
  const data = await parseJsonResponse<PullResult & { error?: string }>(response);

  if (!data.ok) {
    throw new Error(data.error || 'Google Sheet থেকে ডেটা আনা যায়নি / Failed to pull data.');
  }
  return {
    ok: true,
    items: Array.isArray(data.items) ? data.items : [],
    logs: Array.isArray(data.logs) ? data.logs : [],
    serverTime: data.serverTime,
  };
}

export async function pushToSheets(
  webAppUrl: string,
  items: InventoryItem[],
  logs: TransactionLog[]
): Promise<PushResult> {
  const check = validateAppsScriptUrl(webAppUrl);
  if (!check.valid) {
    throw new Error(check.error);
  }

  // Use text/plain;charset=utf-8 to avoid CORS preflight (OPTIONS) which Apps Script does not support
  const response = await fetchWithTimeout(check.cleaned, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'syncAll',
      items,
      logs,
    }),
  });

  const data = await parseJsonResponse<PushResult & { error?: string }>(response);
  if (!data.ok) {
    throw new Error(data.error || 'Google Sheet এ ডেটা সেভ করা যায়নি / Failed to push data.');
  }
  return data;
}
