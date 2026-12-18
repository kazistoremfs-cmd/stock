import { ArrowDownLeft, ArrowUpRight, Calendar, Package, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { InventoryItem, TransactionLog, TransactionType } from '../types/inventory';
import { getLocalDateKey } from './HistoryTable';

interface ProductDetailModalProps {
  item: InventoryItem | null;
  logs: TransactionLog[];
  onClose: () => void;
  onStockIn: (item: InventoryItem) => void;
  onStockOut: (item: InventoryItem) => void;
  onInspectLog?: (log: TransactionLog) => void;
}

type DetailViewMode = 'daily' | 'entries';
type DetailTypeFilter = 'ALL' | TransactionType;

function formatEnglishDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatEnglishDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const dateStr = d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${dateStr} · ${timeStr}`;
  } catch {
    return iso;
  }
}

export function ProductDetailModal({
  item,
  logs,
  onClose,
  onStockIn,
  onStockOut,
  onInspectLog,
}: ProductDetailModalProps) {
  const [viewMode, setViewMode] = useState<DetailViewMode>('daily');
  const [typeFilter, setTypeFilter] = useState<DetailTypeFilter>('ALL');

  useEffect(() => {
    if (!item) return;
    setViewMode('daily');
    setTypeFilter('ALL');
  }, [item?.id]);

  const {
    itemLogs,
    totalInQty,
    totalOutQty,
    inCount,
    outCount,
    lastInLog,
    lastOutLog,
    filteredEntries,
    dailySummaries,
  } = useMemo(() => {
    if (!item) {
      return {
        itemLogs: [] as TransactionLog[],
        totalInQty: 0,
        totalOutQty: 0,
        inCount: 0,
        outCount: 0,
        lastInLog: null as TransactionLog | null,
        lastOutLog: null as TransactionLog | null,
        filteredEntries: [] as TransactionLog[],
        dailySummaries: [] as Array<{
          dateKey: string;
          dateLabel: string;
          inQty: number;
          inEntries: number;
          outQty: number;
          outEntries: number;
        }>,
      };
    }

    const matching = logs
      .filter((log) => log.itemId === item.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    let inSum = 0;
    let outSum = 0;
    let inTotalCount = 0;
    let outTotalCount = 0;
    let latestIn: TransactionLog | null = null;
    let latestOut: TransactionLog | null = null;

    const dailyMap = new Map<
      string,
      {
        dateKey: string;
        dateLabel: string;
        inQty: number;
        inEntries: number;
        outQty: number;
        outEntries: number;
      }
    >();

    for (const log of matching) {
      if (log.type === TransactionType.IN) {
        inSum += log.quantity;
        inTotalCount += 1;
        if (!latestIn) latestIn = log;
      } else {
        outSum += log.quantity;
        outTotalCount += 1;
        if (!latestOut) latestOut = log;
      }

      if (typeFilter !== 'ALL' && log.type !== typeFilter) continue;

      const dateKey = getLocalDateKey(log.timestamp) || 'unknown';
      const existing = dailyMap.get(dateKey) ?? {
        dateKey,
        dateLabel: dateKey === 'unknown' ? '—' : formatEnglishDate(log.timestamp),
        inQty: 0,
        inEntries: 0,
        outQty: 0,
        outEntries: 0,
      };

      if (log.type === TransactionType.IN) {
        existing.inQty = Number((existing.inQty + log.quantity).toFixed(3));
        existing.inEntries += 1;
      } else {
        existing.outQty = Number((existing.outQty + log.quantity).toFixed(3));
        existing.outEntries += 1;
      }
      dailyMap.set(dateKey, existing);
    }

    const entries =
      typeFilter === 'ALL' ? matching : matching.filter((log) => log.type === typeFilter);

    const summaries = Array.from(dailyMap.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );

    return {
      itemLogs: matching,
      totalInQty: Number(inSum.toFixed(3)),
      totalOutQty: Number(outSum.toFixed(3)),
      inCount: inTotalCount,
      outCount: outTotalCount,
      lastInLog: latestIn,
      lastOutLog: latestOut,
      filteredEntries: entries,
      dailySummaries: summaries,
    };
  }, [item, logs, typeFilter]);

  if (!item) return null;

  const isLow = item.currentStock <= item.minStock;
  const isOutOfStock = item.currentStock <= 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-detail-modal-title"
    >
      <div className="bg-white border-0 sm:border sm:border-slate-200 rounded-none sm:rounded-xl w-full h-dvh sm:h-auto sm:max-w-2xl shadow-none sm:shadow-xl overflow-hidden sm:max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="product-detail-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 break-words"
              >
                {item.name}
              </h2>
              <div className="mt-0.5 text-xs text-slate-500 flex items-center gap-1.5 flex-wrap font-tech">
                {item.spec && <span>{item.spec}</span>}
                {item.spec && item.category && <span aria-hidden="true">·</span>}
                {item.category && <span>{item.category}</span>}
                {(item.spec || item.category) && item.barcode && <span aria-hidden="true">·</span>}
                {item.barcode && <span>{item.barcode}</span>}
                {!item.spec && !item.category && !item.barcode && (
                  <span>প্রোডাক্ট স্টক ও লেনদেন বিবরণ</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 bg-slate-50/70 divide-x divide-y sm:divide-y-0 divide-slate-200 shrink-0">
          <div className="p-3 sm:p-3.5">
            <span className="text-[11px] font-medium text-slate-500">বর্তমান মজুদ</span>
            <div className="mt-0.5 font-tech tabular-nums">
              <span className={`text-lg font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                {item.currentStock}
              </span>{' '}
              <span className="text-xs text-slate-500">{item.unit}</span>
            </div>
            <p className="text-[11px] text-slate-500 font-tech tabular-nums mt-0.5">
              সর্বনিম্ন {item.minStock} {item.unit}
            </p>
          </div>

          <div className="p-3 sm:p-3.5">
            <span className="text-[11px] font-medium text-slate-500">লাস্ট জমার তারিখ</span>
            {lastInLog ? (
              <>
                <div className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 font-tech tabular-nums">
                  {formatEnglishDate(lastInLog.timestamp)}
                </div>
                <p className="text-[11px] text-emerald-700 font-medium font-tech tabular-nums mt-0.5">
                  +{lastInLog.quantity} {item.unit}
                  {lastInLog.supplier ? ` · ${lastInLog.supplier}` : ''}
                </p>
              </>
            ) : (
              <div className="mt-1 text-xs font-medium text-slate-400">এখনো জমা হয়নি</div>
            )}
          </div>

          <div className="p-3 sm:p-3.5">
            <span className="text-[11px] font-medium text-slate-500">মোট জমা</span>
            <div className="mt-0.5 font-tech tabular-nums">
              <span className="text-lg font-bold text-emerald-700">+{totalInQty}</span>{' '}
              <span className="text-xs text-slate-500">{item.unit}</span>
            </div>
            <p className="text-[11px] text-slate-500 font-tech tabular-nums mt-0.5">
              মোট {inCount} বার
            </p>
          </div>

          <div className="p-3 sm:p-3.5">
            <span className="text-[11px] font-medium text-slate-500">মোট বের হয়েছে</span>
            <div className="mt-0.5 font-tech tabular-nums">
              <span className="text-lg font-bold text-amber-800">-{totalOutQty}</span>{' '}
              <span className="text-xs text-slate-500">{item.unit}</span>
            </div>
            <p className="text-[11px] text-slate-500 font-tech tabular-nums mt-0.5">
              {lastOutLog ? `শেষ: ${formatEnglishDate(lastOutLog.timestamp)}` : `মোট ${outCount} বার`}
            </p>
          </div>
        </div>

        {/* View & Type Filter Toolbar */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2.5 overflow-x-auto shrink-0">
          <div className="flex items-center p-0.5 sm:p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer font-tech tabular-nums ${
                viewMode === 'daily'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              তারিখ অনুযায়ী ({dailySummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('entries')}
              className={`min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer font-tech tabular-nums ${
                viewMode === 'entries'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              সব এন্ট্রি ({filteredEntries.length})
            </button>
          </div>

          <div className="flex items-center p-0.5 sm:p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer font-tech tabular-nums ${
                typeFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              সব ({itemLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter(TransactionType.IN)}
              className={`min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer font-tech tabular-nums ${
                typeFilter === TransactionType.IN
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              জমা ({inCount})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter(TransactionType.OUT)}
              className={`min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer font-tech tabular-nums ${
                typeFilter === TransactionType.OUT
                  ? 'bg-white text-amber-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বের ({outCount})
            </button>
          </div>
        </div>

        {/* Scrollable History Content */}
        <div className="overflow-y-auto flex-1">
          {filteredEntries.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-semibold text-slate-900">
                এই প্রোডাক্টের কোনো লেনদেন রেকর্ড পাওয়া যায়নি
              </p>
              <p className="text-xs text-slate-500 mt-1">
                নিচের বাটন থেকে নতুন জমা বা ইস্যু এন্ট্রি করতে পারবেন।
              </p>
            </div>
          ) : viewMode === 'daily' ? (
            <div className="divide-y divide-slate-100">
              {dailySummaries.map((day) => (
                <div
                  key={day.dateKey}
                  className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 font-tech tabular-nums">
                    <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{day.dateLabel}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm font-tech tabular-nums">
                    {typeFilter !== TransactionType.OUT && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">জমা:</span>
                        {day.inQty > 0 ? (
                          <span className="font-bold text-emerald-700">
                            +{day.inQty} {item.unit}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              ({day.inEntries} বার)
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </div>
                    )}

                    {typeFilter !== TransactionType.IN && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">বের হয়েছে:</span>
                        {day.outQty > 0 ? (
                          <span className="font-bold text-amber-800">
                            -{day.outQty} {item.unit}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              ({day.outEntries} বার)
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredEntries.map((log) => {
                const isIn = log.type === TransactionType.IN;
                const meta = isIn
                  ? [log.supplier, log.challanNo, log.note].filter(Boolean).join(' · ')
                  : [log.traineeName, log.batch, log.booth, log.note].filter(Boolean).join(' · ');

                return (
                  <div
                    key={log.id}
                    onClick={() => onInspectLog?.(log)}
                    className={`px-4 sm:px-5 py-3 space-y-1 transition-colors ${
                      onInspectLog ? 'hover:bg-slate-50 cursor-pointer' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isIn ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {isIn ? 'জমা' : 'বের / ইস্যু'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-500 font-tech tabular-nums">
                          {formatEnglishDateTime(log.timestamp)}
                        </span>
                      </div>

                      <span
                        className={`text-sm font-bold font-tech tabular-nums shrink-0 ${
                          isIn ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {log.quantity} {log.unit || item.unit}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="truncate">{meta || '—'}</span>
                      <span className="text-[11px] text-slate-400 font-tech tabular-nums shrink-0">
                        পরবর্তী স্টক: {log.balanceAfter} {log.unit || item.unit}
                      </span>
                    </div>

                    {log.performedBy && (
                      <p className="text-[11px] text-slate-400">দ্বারা: {log.performedBy}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onStockIn(item);
              }}
              className="min-h-[40px] px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>+ জমা</span>
            </button>
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => {
                onClose();
                onStockOut(item);
              }}
              className="min-h-[40px] px-3.5 py-2 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed text-amber-900 border border-amber-300 text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>- ইস্যু</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs sm:text-sm font-medium rounded-lg cursor-pointer ml-auto"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
}
