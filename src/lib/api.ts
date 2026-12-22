import type { ThemeConfig } from '../types';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = data?.error || `Permintaan gagal (${res.status}).`;
    throw new ApiError(message, res.status, data?.code);
  }

  return data as T;
}

export async function fetchAuthenticatedBlobUrl(apiPath: string): Promise<string> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(apiPath, { headers });
  if (!res.ok) {
    let errMsg = 'Gagal memuat berkas.';
    try {
      const json = await res.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(errMsg, res.status);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function fetchPdfBlobUrl(submissionId: number, download = false): Promise<string> {
  return fetchAuthenticatedBlobUrl(`/api/submissions/${submissionId}/file${download ? '?download=1' : ''}`);
}

export async function triggerAuthenticatedDownload(apiPath: string, filename: string): Promise<void> {
  const url = await fetchAuthenticatedBlobUrl(apiPath);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function applyThemeToDocument(theme: ThemeConfig): void {
  const root = document.documentElement;
  root.style.setProperty('--bt-accent', theme.accent);
  root.style.setProperty('--bt-accent-soft', theme.accentSoft);
  root.style.setProperty('--bt-accent-text', theme.accentText);
  root.style.setProperty('--bt-bg', theme.bg);
  root.style.setProperty('--bt-surface-muted', theme.surfaceMuted);
}

export function formatIndonesianDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatIndonesianTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toLocalDateTimeInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
