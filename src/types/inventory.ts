export enum TransactionType {
  IN = 'IN',
  OUT = 'OUT',
}

export enum SyncStatus {
  OFFLINE_CACHE = 'offline_cache',
  SYNCING = 'syncing',
  CONNECTED = 'connected',
  ERROR = 'error',
}

export interface InventoryItem {
  id: string;
  name: string;
  spec: string;
  category?: string;
  barcode?: string;
  unit: string;
  currentStock: number;
  minStock: number;
  updatedAt: string;
}

export interface TransactionLog {
  id: string;
  timestamp: string;
  type: TransactionType;
  itemId: string;
  itemName: string;
  itemSpec: string;
  unit: string;
  quantity: number;
  balanceAfter: number;
  // Stock In metadata
  supplier?: string;
  challanNo?: string;
  // Stock Out metadata
  traineeName?: string;
  batch?: string;
  booth?: string;
  // Common note
  note?: string;
  performedBy?: string;
}

export interface StoreInvite {
  id: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  memberEmail: string;
  status: 'pending' | 'accepted';
  memberUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreMember {
  id: string;
  ownerId: string;
  memberUid: string;
  memberEmail: string;
  displayName: string;
  inviteId: string;
  role: 'manager';
  createdAt: string;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  items: InventoryItem[];
  logs: TransactionLog[];
}

export type ActiveTab = 'stock' | 'orders' | 'history';
