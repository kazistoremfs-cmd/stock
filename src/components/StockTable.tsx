import { Edit3, Filter, MessageCircle, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { ITEM_CATEGORIES } from '../data/initialData';
import { InventoryItem } from '../types/inventory';

export const UNCATEGORIZED_FILTER = '__UNCATEGORIZED__';

interface StockTableProps {
  items: InventoryItem[];
  allItems: InventoryItem[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (value: string) => void;
  lowStockOnly: boolean;
  lowStockCount: number;
  onToggleLowStockOnly: () => void;
  onOpenOrderList: () => void;
  onStockIn: (item: InventoryItem) => void;
  onStockOut: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onDeleteItem: (item: InventoryItem) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  canAddItem?: boolean;
  onSelectItem?: (item: InventoryItem) => void;
  onOpenAddItem: () => void;
  onClearFilters: () => void;
}

export function StockTable({
  items,
  allItems,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  lowStockOnly,
  lowStockCount,
  onToggleLowStockOnly,
  onOpenOrderList,
  onStockIn,
  onStockOut,
  onEditItem,
  onDeleteItem,
  canEdit = true,
  canDelete = true,
  canAddItem = true,
  onSelectItem,
  onOpenAddItem,
  onClearFilters,
}: StockTableProps) {
  const hasActiveFilters = searchQuery.trim() !== '' || categoryFilter !== 'ALL' || lowStockOnly;

  const { categoryEntries, uncategorizedCount, totalItemCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let uncategorized = 0;

    for (const cat of ITEM_CATEGORIES) {
      counts.set(cat, 0);
    }

    for (const item of allItems) {
      const cat = (item.category ?? '').trim();
      if (!cat) {
        uncategorized += 1;
      } else {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }

    const entries = Array.from(counts.entries()).map(([category, count]) => ({
      category,
      count,
    }));

    return {
      categoryEntries: entries,
      uncategorizedCount: uncategorized,
      totalItemCount: allItems.length,
    };
  }, [allItems]);

  return (
    <section
      aria-label="বর্তমান স্টকের তালিকা"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Search, Scan & Filter Toolbar */}
      <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="আইটেম বা বারকোড খুঁজুন..."
              className="w-full min-h-[40px] pl-9 pr-3.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <select
              aria-label="ক্যাটাগরি ফিল্টার"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              className="flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600 cursor-pointer font-tech tabular-nums"
            >
              <option value="ALL">সব ক্যাটাগরি ({totalItemCount})</option>
              {categoryEntries.map(({ category, count }) => (
                <option key={category} value={category}>
                  {category} ({count})
                </option>
              ))}
              {uncategorizedCount > 0 && (
                <option value={UNCATEGORIZED_FILTER}>অন্যান্য ({uncategorizedCount})</option>
              )}
            </select>

            <button
              type="button"
              onClick={onToggleLowStockOnly}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer ${
                lowStockOnly
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>কম স্টক</span>
            </button>

            {lowStockCount > 0 && (
              <button
                type="button"
                onClick={onOpenOrderList}
                className="flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>অর্ডার ({lowStockCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Category-wise Total Item Count Bar */}
        <div
          role="group"
          aria-label="ক্যাটাগরি অনুযায়ী মোট আইটেম সংখ্যা"
          className="flex items-center gap-1.5 overflow-x-auto pt-0.5 pb-0.5"
        >
          <button
            type="button"
            onClick={() => onCategoryFilterChange('ALL')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
              categoryFilter === 'ALL'
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span>সব</span>
            <span
              className={`font-tech tabular-nums ${
                categoryFilter === 'ALL' ? 'text-amber-300' : 'text-slate-500'
              }`}
            >
              {totalItemCount}
            </span>
          </button>

          {categoryEntries.map(({ category, count }) => {
            const isActive = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => onCategoryFilterChange(isActive ? 'ALL' : category)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{category}</span>
                <span
                  className={`font-tech tabular-nums ${
                    isActive ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          {uncategorizedCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onCategoryFilterChange(
                  categoryFilter === UNCATEGORIZED_FILTER ? 'ALL' : UNCATEGORIZED_FILTER
                )
              }
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                categoryFilter === UNCATEGORIZED_FILTER
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>অন্যান্য</span>
              <span
                className={`font-tech tabular-nums ${
                  categoryFilter === UNCATEGORIZED_FILTER ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {uncategorizedCount}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="py-12 px-6 text-center">
          <p className="text-sm font-semibold text-slate-900">কোনো আইটেম পাওয়া যায়নি</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="min-h-[38px] px-4 py-1.5 bg-slate-900 text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                সকল স্টক দেখুন
              </button>
            )}
            {canAddItem && (
              <button
                type="button"
                onClick={onOpenAddItem}
                className="min-h-[38px] px-4 py-1.5 bg-white border border-slate-200 text-slate-800 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-amber-600" />
                <span>নতুন আইটেম</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Compact Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-4">আইটেম</th>
                  <th className="py-2.5 px-4 text-right">মজুদ</th>
                  <th className="py-2.5 px-4 text-right">সর্বনিম্ন</th>
                  <th className="py-2.5 px-4">অবস্থা</th>
                  <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((item) => {
                  const isLow = item.currentStock <= item.minStock;
                  const isOut = item.currentStock <= 0;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isLow ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectItem?.(item)}
                          className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 rounded"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-900 group-hover:text-amber-700 group-hover:underline underline-offset-2 transition-colors">
                              {item.name}
                            </span>
                            {item.spec && (
                              <span className="text-xs text-slate-500 font-tech">{item.spec}</span>
                            )}
                            {item.category && (
                              <span className="px-1.5 py-0.5 text-[11px] font-tech font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                                {item.category}
                              </span>
                            )}
                          </div>
                          {item.barcode && (
                            <div className="text-xs text-slate-400 font-tech mt-0.5">
                              {item.barcode}
                            </div>
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-4 text-right font-tech tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}
                        >
                          {item.currentStock}
                        </span>{' '}
                        <span className="text-xs text-slate-500">{item.unit}</span>
                      </td>

                      <td className="py-2.5 px-4 text-right font-tech tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {item.minStock} {item.unit}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap text-xs font-semibold">
                        {isOut ? (
                          <span className="text-red-700">শেষ</span>
                        ) : isLow ? (
                          <span className="text-red-700">কম</span>
                        ) : (
                          <span className="text-emerald-700">ঠিক আছে</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onStockIn(item)}
                            className="min-h-[32px] px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            + জমা
                          </button>
                          <button
                            type="button"
                            onClick={() => onStockOut(item)}
                            disabled={isOut}
                            className="min-h-[32px] px-2.5 py-1 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed text-amber-900 border border-amber-300 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            - ইস্যু
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEditItem(item)}
                              aria-label={`${item.name} সম্পাদনা`}
                              className="min-h-[32px] min-w-[32px] p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer flex items-center justify-center"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteItem(item)}
                              aria-label={`${item.name} মুছে ফেলুন`}
                              className="min-h-[32px] min-w-[32px] p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Card List */}
          <div className="md:hidden divide-y divide-slate-200">
            {items.map((item) => {
              const isLow = item.currentStock <= item.minStock;
              const isOut = item.currentStock <= 0;

              return (
                <div
                  key={item.id}
                  className={`p-3.5 space-y-2.5 ${isLow ? 'bg-red-50/40' : 'bg-white'}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectItem?.(item)}
                    className="w-full text-left flex items-start justify-between gap-2 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 rounded"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-amber-700 group-hover:underline underline-offset-2 break-words">
                          {item.name}
                        </h3>
                        {item.spec && (
                          <span className="text-xs text-slate-500 font-tech">{item.spec}</span>
                        )}
                        {item.category && (
                          <span className="px-1.5 py-0.5 text-[10px] font-tech font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                            {item.category}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        {item.barcode && (
                          <>
                            <span className="font-tech break-all">{item.barcode}</span>
                            <span>·</span>
                          </>
                        )}
                        {isOut ? (
                          <span className="text-red-700 font-medium">স্টক শেষ</span>
                        ) : isLow ? (
                          <span className="text-red-700 font-medium">
                            স্টক কম (সর্বনিম্ন {item.minStock})
                          </span>
                        ) : (
                          <span>
                            সর্বনিম্ন {item.minStock} {item.unit}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right font-tech tabular-nums shrink-0">
                      <span
                        className={`text-lg font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}
                      >
                        {item.currentStock}
                      </span>{' '}
                      <span className="text-xs text-slate-500">{item.unit}</span>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStockIn(item)}
                      className="flex-1 min-h-[40px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      + জমা
                    </button>
                    <button
                      type="button"
                      onClick={() => onStockOut(item)}
                      disabled={isOut}
                      className="flex-1 min-h-[40px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 text-amber-900 border border-amber-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      - ইস্যু
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEditItem(item)}
                        aria-label={`${item.name} সম্পাদনা`}
                        className="min-h-[40px] min-w-[40px] p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors cursor-pointer flex items-center justify-center shrink-0"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item)}
                        aria-label={`${item.name} মুছে ফেলুন`}
                        className="min-h-[40px] min-w-[40px] p-2 bg-slate-50 hover:bg-red-50 text-slate-500 hover:text-red-700 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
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
