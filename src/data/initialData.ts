import { InventoryItem, TransactionLog } from '../types/inventory';

export const COMMON_UNITS = ['Packet', 'kg', 'Roll', 'Cylinder', 'Pcs', 'Box', 'Pair', 'Feet', 'Set'];

export const ITEM_CATEGORIES = ['MIG', 'TIG', 'SEFTY', 'DISK', 'PLATE', 'TOOLS', 'ইলেক্ট্রোড রড'] as const;

export const WELDING_BATCH_PRESETS = ['SMAW', 'GTAW', 'FCAW', 'GMAW', '3G', '4G', '6G'];

export const LEGACY_SAMPLE_ITEM_IDS = new Set([
  'item-e6013-25',
  'item-e6013-32',
  'item-e7018-32',
  'item-er70s6-tig',
  'item-er70s6-mig',
  'item-gas-argon',
  'item-gas-co2',
  'item-disc-cut-4',
  'item-ppe-gloves',
  'item-ms-plate-10',
  'item-ms-pipe-6',
  'item-tool-holder',
]);

export const LEGACY_SAMPLE_LOG_IDS = new Set([
  'log-init-1',
  'log-init-2',
  'log-init-3',
]);

export function createInitialItems(): InventoryItem[] {
  return [];
}

export function createInitialLogs(): TransactionLog[] {
  return [];
}
