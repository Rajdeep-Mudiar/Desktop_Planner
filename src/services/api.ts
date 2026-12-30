import { invoke } from '@tauri-apps/api/core';

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function api<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Tauri desktop backend unavailable for command: ${cmd}. Run LIFE OS via Tauri.`);
  }
  return invoke<T>(cmd, args);
}

export function formatMoney(minor: number, symbol = '₹'): string {
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const major = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const formatted = major.toLocaleString('en-IN');
  return `${neg ? '-' : ''}${symbol}${formatted}${frac === '00' ? '' : '.' + frac}`;
}

export function parseMoneyToMinor(input: string): number {
  const cleaned = input.replace(/[^\d.]/g, '').trim();
  if (!cleaned) return 0;
  const [majorStr, fracStr = ''] = cleaned.split('.');
  const major = parseInt(majorStr || '0', 10);
  const frac = parseInt(fracStr.slice(0, 2).padEnd(2, '0'), 10);
  if (Number.isNaN(major) || Number.isNaN(frac)) return 0;
  return major * 100 + frac;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysLocalStr(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map(Number);
  const dt =
    parts.length === 3 && !parts.some((n) => Number.isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2] + days)
      : (() => {
          const n = new Date();
          return new Date(n.getFullYear(), n.getMonth(), n.getDate() + days);
        })();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function tomorrowStr(): string {
  return addDaysLocalStr(todayStr(), 1);
}

export function monthKeyStr(): string {
  return todayStr().slice(0, 7);
}
