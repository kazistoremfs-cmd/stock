import { BackupPayload, InventoryItem, TransactionLog, TransactionType } from '../types/inventory';

function escapeCsvCell(value: string | number | undefined): string {
  let str = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function exportStockCsv(items: InventoryItem[]) {
  const headers = [
    'ID',
    'Item Name',
    'Size / Spec',
    'Category',
    'Barcode',
    'Unit',
    'Current Stock',
    'Min Alert Level',
    'Status',
    'Last Updated',
  ];

  const rows = items.map((item) => {
    const status = item.currentStock <= item.minStock ? 'LOW STOCK' : 'OK';
    return [
      item.id,
      item.name,
      item.spec,
      item.category || '',
      item.barcode || '',
      item.unit,
      item.currentStock,
      item.minStock,
      status,
      item.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Add UTF-8 BOM so Microsoft Excel renders Bangla Unicode cleanly
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  downloadFile(csvContent, `weldstore-stock-${todayStamp()}.csv`, 'text/csv;charset=utf-8;');
}

export function exportLogsCsv(logs: TransactionLog[]) {
  const headers = [
    'Log ID',
    'Date & Time',
    'Type',
    'Item Name',
    'Spec',
    'Quantity',
    'Unit',
    'Balance After',
    'Supplier',
    'Challan No',
    'Trainee Name',
    'Batch / Process',
    'Booth',
    'Note',
    'Performed By',
  ];

  const rows = logs.map((log) =>
    [
      log.id,
      new Date(log.timestamp).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      log.type === TransactionType.IN ? 'Stock In (জমা)' : 'Stock Out (ইস্যু)',
      log.itemName,
      log.itemSpec,
      log.quantity,
      log.unit,
      log.balanceAfter,
      log.supplier || '',
      log.challanNo || '',
      log.traineeName || '',
      log.batch || '',
      log.booth || '',
      log.note || '',
      log.performedBy || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  downloadFile(csvContent, `weldstore-logs-${todayStamp()}.csv`, 'text/csv;charset=utf-8;');
}

export function exportJsonBackup(items: InventoryItem[], logs: TransactionLog[]) {
  const payload: BackupPayload = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    items,
    logs,
  };
  downloadFile(
    JSON.stringify(payload, null, 2),
    `weldstore-backup-${todayStamp()}.json`,
    'application/json;charset=utf-8;'
  );
}

const MAX_BACKUP_TEXT_BYTES = 5 * 1024 * 1024;
const MAX_BACKUP_ITEMS = 1000;
const MAX_BACKUP_LOGS = 5000;
const MAX_STOCK_NUMBER = 10_000_000;

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function clampBoundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(3))));
}

export function parseJsonBackup(rawText: string): { items: InventoryItem[]; logs: TransactionLog[] } {
  if (typeof rawText !== 'string' || rawText.length > MAX_BACKUP_TEXT_BYTES) {
    throw new Error('ব্যাকআপ ফাইলটি ৫ মেগাবাইটের বেশি হতে পারবে না।');
  }

  const parsed = JSON.parse(rawText) as Partial<BackupPayload>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.items) ||
    !Array.isArray(parsed.logs)
  ) {
    throw new Error('সঠিক স্টোর JSON ব্যাকআপ ফাইল নয়।');
  }

  if (parsed.items.length > MAX_BACKUP_ITEMS || parsed.logs.length > MAX_BACKUP_LOGS) {
    throw new Error('ব্যাকআপ ফাইলে অনুমোদিত সীমার চেয়ে বেশি রেকর্ড রয়েছে।');
  }

  const items: InventoryItem[] = parsed.items.map((item, idx) => {
    if (!item || typeof item !== 'object' || typeof item.name !== 'string' || typeof item.unit !== 'string') {
      throw new Error(`আইটেম ডেটা ত্রুটিপূর্ণ (সারি ${idx + 1})।`);
    }
    const cleanName = clampText(item.name, 120);
    const cleanUnit = clampText(item.unit, 40) || 'Pcs';
    if (!cleanName) {
      throw new Error(`আইটেমের নাম ফাঁকা রয়েছে (সারি ${idx + 1})।`);
    }
    const cleanCategory = clampText(item.category, 40);
    const cleanBarcode = clampText(item.barcode, 80);
    return {
      id: clampText(item.id, 128) || `item-${Date.now()}-${idx}`,
      name: cleanName,
      spec: clampText(item.spec, 120),
      category: cleanCategory || undefined,
      barcode: cleanBarcode || undefined,
      unit: cleanUnit,
      currentStock: clampBoundedNumber(item.currentStock, 0, MAX_STOCK_NUMBER, 0),
      minStock: clampBoundedNumber(item.minStock, 0, MAX_STOCK_NUMBER, 0),
      updatedAt: clampText(item.updatedAt, 64) || new Date().toISOString(),
    };
  });

  const logs: TransactionLog[] = parsed.logs.map((log, idx) => {
    if (!log || typeof log !== 'object') {
      throw new Error(`লগ ডেটা ত্রুটিপূর্ণ (সারি ${idx + 1})।`);
    }
    return {
      id: clampText(log.id, 128) || `log-${Date.now()}-${idx}`,
      timestamp: clampText(log.timestamp, 64) || new Date().toISOString(),
      type: log.type === TransactionType.IN ? TransactionType.IN : TransactionType.OUT,
      itemId: clampText(log.itemId, 128),
      itemName: clampText(log.itemName, 120) || 'আইটেম',
      itemSpec: clampText(log.itemSpec, 120),
      unit: clampText(log.unit, 40) || 'Pcs',
      quantity: clampBoundedNumber(log.quantity, 0.001, MAX_STOCK_NUMBER, 1),
      balanceAfter: clampBoundedNumber(log.balanceAfter, 0, MAX_STOCK_NUMBER, 0),
      supplier: clampText(log.supplier, 120),
      challanNo: clampText(log.challanNo, 80),
      traineeName: clampText(log.traineeName, 120),
      batch: clampText(log.batch, 80),
      booth: clampText(log.booth, 80),
      note: clampText(log.note, 250),
      performedBy: clampText(log.performedBy, 120) || undefined,
    };
  });

  return { items, logs };
}
