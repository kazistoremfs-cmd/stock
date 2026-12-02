import { Check, CheckCircle2, Copy, MessageCircle, ShoppingCart } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { InventoryItem } from '../types/inventory';

interface OrderListViewProps {
  lowStockItems: InventoryItem[];
  onGoToStock: () => void;
}

export function OrderListView({ lowStockItems, onGoToStock }: OrderListViewProps) {
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [orderNote, setOrderNote] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const lowIds = new Set(lowStockItems.map((i) => i.id));
    setExcludedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (lowIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [lowStockItems]);

  const selectedItems = useMemo(
    () => lowStockItems.filter((item) => !excludedIds.has(item.id)),
    [lowStockItems, excludedIds]
  );

  const toggleItem = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedItems.length === lowStockItems.length) {
      setExcludedIds(new Set(lowStockItems.map((i) => i.id)));
    } else {
      setExcludedIds(new Set());
    }
  };

  const formattedMessage = useMemo(() => {
    if (selectedItems.length === 0) return '';

    const todayLabel = new Date().toLocaleDateString('bn-BD', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    const lines: string[] = [`*অর্ডার লিস্ট (${todayLabel})*`, ''];

    selectedItems.forEach((item, index) => {
      const specPart = item.spec ? ` (${item.spec})` : '';
      lines.push(`${index + 1}. ${item.name}${specPart}`);
    });

    if (orderNote.trim()) {
      lines.push('');
      lines.push(`নোট: ${orderNote.trim()}`);
    }

    return lines.join('\n');
  }, [selectedItems, orderNote]);

  const whatsappHref = useMemo(() => {
    if (!formattedMessage) return '#';
    return `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;
  }, [formattedMessage]);

  const handleCopy = async () => {
    if (!formattedMessage) return;
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (lowStockItems.length === 0) {
    return (
      <section
        aria-label="অটো অর্ডার লিস্ট"
        className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center"
      >
        <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2.5" />
        <h2 className="text-base font-bold text-slate-900">কোনো লো-স্টক আইটেম নেই</h2>
        <button
          type="button"
          onClick={onGoToStock}
          className="mt-4 min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium rounded-lg cursor-pointer"
        >
          সকল স্টক দেখুন
        </button>
      </section>
    );
  }

  const allSelected = selectedItems.length === lowStockItems.length;

  return (
    <section aria-label="অটো অর্ডার লিস্ট" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Column */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="p-3.5 sm:p-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-red-600 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              অর্ডার লিস্ট ({selectedItems.length}/{lowStockItems.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={toggleAll}
            className="min-h-[32px] px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            {allSelected ? 'সব বাদ' : 'সব ঠিক'}
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {lowStockItems.map((item) => {
            const checked = !excludedIds.has(item.id);

            return (
              <label
                key={item.id}
                className={`px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors ${
                  checked ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 opacity-55'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleItem(item.id)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600 cursor-pointer shrink-0"
                />
                <div className="flex-1 min-w-0 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                    {item.spec && (
                      <span className="ml-1.5 text-xs text-slate-500 font-tech">{item.spec}</span>
                    )}
                  </div>
                  <span className="text-xs font-tech tabular-nums text-red-700 font-semibold shrink-0">
                    {item.currentStock} {item.unit}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Right Column */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 h-fit">
        <input
          type="text"
          value={orderNote}
          onChange={(e) => setOrderNote(e.target.value)}
          placeholder="নোট (ঐচ্ছিক)..."
          className="w-full min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-amber-600"
        />

        <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-800 whitespace-pre-wrap font-bangla leading-relaxed max-h-64 overflow-y-auto">
          {formattedMessage || 'কমপক্ষে একটি আইটেম নির্বাচন করুন...'}
        </pre>

        <div className="flex flex-wrap gap-2">
          {selectedItems.length > 0 ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] min-h-[42px] px-3.5 py-2 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>হোয়াটসঅ্যাপে পাঠান</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 min-w-[180px] min-h-[42px] px-3.5 py-2 bg-slate-200 text-slate-500 text-xs sm:text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>হোয়াটসঅ্যাপে পাঠান</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            disabled={selectedItems.length === 0}
            className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>কপি হয়েছে</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" />
                <span>কপি</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
