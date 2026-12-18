import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Cloud,
  CloudOff,
  Package,
  RefreshCw,
} from 'lucide-react';
import { SyncStatus } from '../types/inventory';

interface SummaryCardsProps {
  totalItems: number;
  lowStockCount: number;
  todayInCount: number;
  todayInEntries: number;
  todayOutCount: number;
  todayOutEntries: number;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  hasSyncUrl: boolean;
  onSyncNow: () => void;
  onOpenSettings: () => void;
  onShowAllStock: () => void;
  onFilterLowStock: () => void;
  onShowTodayIn: () => void;
  onShowTodayOut: () => void;
  onQuickStockIn: () => void;
  onQuickStockOut: () => void;
}

export function SummaryCards({
  totalItems,
  lowStockCount,
  todayInCount,
  todayInEntries,
  todayOutCount,
  todayOutEntries,
  syncStatus,
  lastSyncedAt,
  hasSyncUrl,
  onSyncNow,
  onOpenSettings,
  onShowAllStock,
  onFilterLowStock,
  onShowTodayIn,
  onShowTodayOut,
  onQuickStockIn,
  onQuickStockOut,
}: SummaryCardsProps) {
  const formatSyncTime = (iso: string | null) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return '';
    }
  };

  const renderSyncIndicator = () => {
    if (syncStatus === SyncStatus.SYNCING) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-700">
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>সিঙ্ক হচ্ছে...</span>
        </span>
      );
    }

    if (syncStatus === SyncStatus.CONNECTED) {
      const t = formatSyncTime(lastSyncedAt);
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
          <Cloud className="w-3.5 h-3.5 shrink-0" />
          <span>{hasSyncUrl ? `সংযুক্ত${t ? ` (${t})` : ''}` : 'ক্লাউড সুরক্ষিত'}</span>
        </span>
      );
    }

    if (syncStatus === SyncStatus.ERROR && hasSyncUrl) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-red-700">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>অফলাইন ক্যাশ</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <CloudOff className="w-3.5 h-3.5 shrink-0" />
        <span>অফলাইন ক্যাশ</span>
      </span>
    );
  };

  return (
    <section aria-label="স্টোর সারসংক্ষেপ" className="space-y-3.5">
      {/* Compact Context Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            স্টোর রুম ড্যাশবোর্ড
          </h1>
          {renderSyncIndicator()}
        </div>

        {/* Quick Operational Actions */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-2">
          <button
            type="button"
            onClick={onQuickStockIn}
            className="min-h-[40px] sm:min-h-[38px] px-2 sm:px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1 cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>+ জমা</span>
          </button>

          <button
            type="button"
            onClick={onQuickStockOut}
            className="min-h-[40px] sm:min-h-[38px] px-2 sm:px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1 cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span>- ইস্যু</span>
          </button>

          {hasSyncUrl ? (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncStatus === SyncStatus.SYNCING}
              className="min-h-[40px] sm:min-h-[38px] px-2 sm:px-3 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 border border-slate-200 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${
                  syncStatus === SyncStatus.SYNCING ? 'animate-spin' : ''
                }`}
              />
              <span>সিঙ্ক</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[40px] sm:min-h-[38px] px-2 sm:px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">Google Sheet</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Minimal KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {/* Card 1: Total Items */}
        <button
          type="button"
          onClick={onShowAllStock}
          className="text-left bg-white border border-slate-200 hover:border-amber-400 hover:bg-slate-50/70 rounded-xl p-3.5 sm:p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">মোট আইটেম</span>
            <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900 font-tech tabular-nums">
              {totalItems}
            </span>
            <span className="text-xs text-slate-500">টি</span>
          </div>
        </button>

        {/* Card 2: Low Stock Alerts */}
        <button
          type="button"
          onClick={onFilterLowStock}
          className={`text-left rounded-xl p-3.5 sm:p-4 border transition-colors cursor-pointer ${
            lowStockCount > 0
              ? 'bg-red-50/70 border-red-300 hover:bg-red-50'
              : 'bg-white border-slate-200 hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                lowStockCount > 0 ? 'text-red-800' : 'text-slate-600'
              }`}
            >
              কম স্টক
            </span>
            <AlertTriangle
              className={`w-3.5 h-3.5 shrink-0 ${
                lowStockCount > 0 ? 'text-red-600' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-bold font-tech tabular-nums ${
                lowStockCount > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {lowStockCount}
            </span>
            <span
              className={`text-xs font-medium ${
                lowStockCount > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {lowStockCount > 0 ? 'রিস্টক জরুরি' : 'স্বাভাবিক'}
            </span>
          </div>
        </button>

        {/* Card 3: Today's Stock In */}
        <button
          type="button"
          onClick={onShowTodayIn}
          className="text-left bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 rounded-xl p-3.5 sm:p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">আজকের জমা</span>
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900 font-tech tabular-nums">
              {todayInCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">({todayInEntries} বার)</span>
          </div>
        </button>

        {/* Card 4: Today's Issued Out */}
        <button
          type="button"
          onClick={onShowTodayOut}
          className="text-left bg-white border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 rounded-xl p-3.5 sm:p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">আজকের ইস্যু</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900 font-tech tabular-nums">
              {todayOutCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">({todayOutEntries} বার)</span>
          </div>
        </button>
      </div>
    </section>
  );
}
