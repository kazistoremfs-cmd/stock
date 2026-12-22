import { Calendar, ChevronRight, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TransactionLog, TransactionType } from '../types/inventory';

export function getLocalDateKey(input: string | Date = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface HistoryTableProps {
  logs: TransactionLog[];
  typeFilter: 'ALL' | TransactionType;
  onTypeFilterChange: (type: 'ALL' | TransactionType) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onSelectToday: () => void;
  onResetFilters: () => void;
  onViewLog?: (log: TransactionLog) => void;
}

export function HistoryTable({
  logs,
  typeFilter,
  onTypeFilterChange,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onSelectToday,
  onResetFilters,
  onViewLog,
}: HistoryTableProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const todayKey = getLocalDateKey();
  const isTodayActive = dateFrom === todayKey && dateTo === todayKey;
  const hasDateFilter = Boolean(dateFrom || dateTo);
  const hasAnyFilter = Boolean(searchQuery || typeFilter !== 'ALL' || hasDateFilter);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return logs.filter((log) => {
      if (typeFilter !== 'ALL' && log.type !== typeFilter) return false;

      if (hasDateFilter) {
        const logKey = getLocalDateKey(log.timestamp);
        if (!logKey) return false;

        if (dateFrom && dateTo) {
          const [start, end] = dateFrom <= dateTo ? [dateFrom, dateTo] : [dateTo, dateFrom];
          if (logKey < start || logKey > end) return false;
        } else if (dateFrom) {
          if (logKey < dateFrom) return false;
        } else if (dateTo) {
          if (logKey > dateTo) return false;
        }
      }

      if (!q) return true;
      const searchable = [
        log.itemName,
        log.itemSpec,
        log.supplier,
        log.challanNo,
        log.traineeName,
        log.batch,
        log.booth,
        log.note,
        log.performedBy,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(q);
    });
  }, [logs, searchQuery, typeFilter, dateFrom, dateTo, hasDateFilter]);

  const currentYear = new Date().getFullYear();

  const formatTimestamp = (iso: string) => {
    try {
      const date = new Date(iso);
      const datePart = date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        ...(date.getFullYear() !== currentYear ? { year: 'numeric' } : {}),
      });
      const timePart = date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return `${datePart} · ${timePart}`;
    } catch {
      return iso;
    }
  };

  return (
    <section
      aria-label="লেনদেনের ইতিহাস"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Compact Toolbar */}
      <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="আইটেম, নাম, ব্যাচ বা বুথ খুঁজুন..."
              className="w-full min-h-[40px] pl-9 pr-3.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 sm:flex-initial grid grid-cols-3 sm:flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onTypeFilterChange('ALL')}
                className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                সব
              </button>
              <button
                type="button"
                onClick={() => onTypeFilterChange(TransactionType.IN)}
                className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === TransactionType.IN
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                জমা
              </button>
              <button
                type="button"
                onClick={() => onTypeFilterChange(TransactionType.OUT)}
                className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === TransactionType.OUT
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ইস্যু
              </button>
            </div>

            <button
              type="button"
              onClick={onSelectToday}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                isTodayActive
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>আজকের</span>
            </button>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onResetFilters();
                }}
                className="text-xs text-amber-700 hover:text-amber-800 font-medium underline underline-offset-2 px-1 whitespace-nowrap cursor-pointer"
              >
                সব দেখুন
              </button>
            )}
          </div>
        </div>

        {/* Date Range Filter */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-0.5">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
              <label htmlFor="history-date-from" className="text-[11px] sm:text-xs text-slate-500 whitespace-nowrap shrink-0">
                থেকে:
              </label>
              <input
                id="history-date-from"
                type="date"
                value={dateFrom}
                max={dateTo || todayKey}
                onChange={(e) => onDateFromChange(e.target.value)}
                className="w-full sm:w-auto sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm font-tech tabular-nums text-slate-900 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
              <label htmlFor="history-date-to" className="text-[11px] sm:text-xs text-slate-500 whitespace-nowrap shrink-0">
                পর্যন্ত:
              </label>
              <input
                id="history-date-to"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                max={todayKey}
                onChange={(e) => onDateToChange(e.target.value)}
                className="w-full sm:w-auto sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm font-tech tabular-nums text-slate-900 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
              />
            </div>
          </div>

          {hasDateFilter && (
            <button
              type="button"
              onClick={() => {
                onDateFromChange('');
                onDateToChange('');
              }}
              aria-label="তারিখ ফিল্টার মুছুন"
              className="self-start sm:self-auto min-h-[38px] px-2 py-1 text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>মুছুন</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredLogs.length === 0 ? (
        <div className="py-12 px-6 text-center">
          <p className="text-sm font-semibold text-slate-900">কোনো লেনদেন পাওয়া যায়নি</p>
        </div>
      ) : (
        <>
          {/* Desktop Compact Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-4">সময়</th>
                  <th className="py-2.5 px-4">ধরন</th>
                  <th className="py-2.5 px-4">আইটেম</th>
                  <th className="py-2.5 px-4 text-right">পরিমাণ</th>
                  <th className="py-2.5 px-4">বিবরণ</th>
                  {onViewLog && <th className="py-2.5 px-4 text-right">বিস্তারিত</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLogs.map((log) => {
                  const isIn = log.type === TransactionType.IN;
                  const meta = isIn
                    ? [log.supplier, log.challanNo, log.note].filter(Boolean).join(' · ')
                    : [log.traineeName, log.batch, log.booth, log.note].filter(Boolean).join(' · ');

                  return (
                    <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 text-xs text-slate-500 font-tech tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.timestamp)}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap text-xs font-semibold">
                        <span className={isIn ? 'text-emerald-700' : 'text-amber-800'}>
                          {isIn ? 'জমা' : 'ইস্যু'}
                        </span>
                      </td>

                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900">{log.itemName}</span>
                        {log.itemSpec && (
                          <span className="ml-1.5 text-xs text-slate-500 font-tech">
                            {log.itemSpec}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-right font-tech tabular-nums whitespace-nowrap">
                        <span className={`font-bold ${isIn ? 'text-emerald-700' : 'text-amber-800'}`}>
                          {isIn ? '+' : '-'}
                          {log.quantity} {log.unit}
                        </span>
                      </td>

                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        <div>{meta || '—'}</div>
                        {log.performedBy && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            দ্বারা: {log.performedBy}
                          </div>
                        )}
                      </td>
                      {onViewLog && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onViewLog(log)}
                            aria-label={`${log.itemName} সম্পূর্ণ বিবরণ দেখুন`}
                            className="min-h-[32px] min-w-[32px] p-1.5 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors cursor-pointer inline-flex items-center justify-center"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact List */}
          <div className="md:hidden divide-y divide-slate-200">
            {filteredLogs.map((log) => {
              const isIn = log.type === TransactionType.IN;
              const meta = isIn
                ? [log.supplier, log.challanNo, log.note].filter(Boolean).join(' · ')
                : [log.traineeName, log.batch, log.booth, log.note].filter(Boolean).join(' · ');

              return (
                <div key={log.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${isIn ? 'text-emerald-700' : 'text-amber-800'}`}>
                      {isIn ? 'জমা' : 'ইস্যু'}
                    </span>
                    <span className="text-slate-500 font-tech tabular-nums">
                      {formatTimestamp(log.timestamp)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-slate-900">{log.itemName}</span>
                      {log.itemSpec && (
                        <span className="ml-1.5 text-xs text-slate-500 font-tech">{log.itemSpec}</span>
                      )}
                    </div>
                    <span
                      className={`text-sm font-bold font-tech tabular-nums shrink-0 ${
                        isIn ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {log.quantity} {log.unit}
                    </span>
                  </div>

                  {meta && <p className="text-xs text-slate-500">{meta}</p>}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {log.performedBy ? (
                      <p className="text-[11px] text-slate-400">দ্বারা: {log.performedBy}</p>
                    ) : (
                      <span />
                    )}
                    {onViewLog && (
                      <button
                        type="button"
                        onClick={() => onViewLog(log)}
                        aria-label={`${log.itemName} সম্পূর্ণ বিবরণ দেখুন`}
                        className="min-h-[34px] min-w-[34px] p-1.5 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
