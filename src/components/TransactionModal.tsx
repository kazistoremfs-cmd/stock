import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Search, X } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { WELDING_BATCH_PRESETS } from '../data/initialData';
import { InventoryItem, TransactionType } from '../types/inventory';

interface TransactionModalProps {
  isOpen: boolean;
  mode: TransactionType;
  items: InventoryItem[];
  preselectedItem: InventoryItem | null;
  onClose: () => void;
  onSubmit: (payload: {
    type: TransactionType;
    itemId: string;
    quantity: number;
    supplier?: string;
    challanNo?: string;
    traineeName?: string;
    batch?: string;
    booth?: string;
    note?: string;
  }) => Promise<void> | void;
}

export function TransactionModal({
  isOpen,
  mode,
  items,
  preselectedItem,
  onClose,
  onSubmit,
}: TransactionModalProps) {
  const [activeMode, setActiveMode] = useState<TransactionType>(mode);
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [isItemDropdownOpen, setIsItemDropdownOpen] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [quantity, setQuantity] = useState<string>('1');
  const [supplier, setSupplier] = useState('');
  const [challanNo, setChallanNo] = useState('');
  const [traineeName, setTraineeName] = useState('');
  const [batch, setBatch] = useState('');
  const [booth, setBooth] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const itemPickerRef = useRef<HTMLDivElement | null>(null);
  const itemSearchInputRef = useRef<HTMLInputElement | null>(null);
  const submitLockRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const preselectedItemId = preselectedItem?.id ?? '';

  useEffect(() => {
    if (!isOpen) return;
    setActiveMode(mode);
    setSelectedItemId(preselectedItemId || itemsRef.current[0]?.id || '');
    setIsItemDropdownOpen(false);
    setItemSearchQuery('');
    setQuantity('1');
    setSupplier('');
    setChallanNo('');
    setTraineeName('');
    setBatch('');
    setBooth('');
    setNote('');
    setError('');
    setIsSubmitting(false);
    submitLockRef.current = false;
  }, [isOpen, mode, preselectedItemId]);

  useEffect(() => {
    if (!isOpen || selectedItemId || items.length === 0) return;
    setSelectedItemId(items[0].id);
  }, [isOpen, selectedItemId, items]);

  useEffect(() => {
    if (!isItemDropdownOpen) return;
    const focusTimer = window.setTimeout(() => {
      itemSearchInputRef.current?.focus();
    }, 30);
    const handleOutside = (e: MouseEvent) => {
      if (itemPickerRef.current && !itemPickerRef.current.contains(e.target as Node)) {
        setIsItemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [isItemDropdownOpen]);

  const filteredItems = useMemo(() => {
    const q = itemSearchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = `${item.name} ${item.spec} ${item.category ?? ''} ${item.unit} ${item.barcode ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, itemSearchQuery]);

  if (!isOpen) return null;

  const selectedItem = items.find((i) => i.id === selectedItemId) ?? null;
  const parsedQty = Number(quantity);
  const isValidQty = !Number.isNaN(parsedQty) && parsedQty > 0;
  const isOut = activeMode === TransactionType.OUT;
  const exceedsStock =
    isOut && selectedItem !== null && isValidQty && parsedQty > selectedItem.currentStock;

  const projectedBalance =
    selectedItem && isValidQty
      ? isOut
        ? selectedItem.currentStock - parsedQty
        : selectedItem.currentStock + parsedQty
      : selectedItem?.currentStock ?? 0;

  const handleBatchPresetClick = (preset: string) => {
    setBatch((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      const parts = trimmed.split(/\s*·\s*/).filter(Boolean);
      if (parts.includes(preset)) {
        return parts.filter((p) => p !== preset).join(' · ');
      }
      return [...parts, preset].join(' · ');
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    if (!selectedItem) {
      setError('একটি আইটেম নির্বাচন করুন।');
      return;
    }
    if (!isValidQty) {
      setError('সঠিক পরিমাণ (০ এর বেশি) লিখুন।');
      return;
    }
    if (isOut && parsedQty > selectedItem.currentStock) {
      setError(
        `অপর্যাপ্ত স্টক! বর্তমান মজুদ ${selectedItem.currentStock} ${selectedItem.unit}। এর বেশি ইস্যু করা যাবে না।`
      );
      return;
    }
    if (isOut && !traineeName.trim() && !batch.trim()) {
      setError('প্রশিক্ষণার্থীর নাম অথবা ব্যাচ উল্লেখ করুন।');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await onSubmit({
        type: activeMode,
        itemId: selectedItem.id,
        quantity: parsedQty,
        supplier: !isOut ? supplier.trim() : undefined,
        challanNo: !isOut ? challanNo.trim() : undefined,
        traineeName: isOut ? traineeName.trim() : undefined,
        batch: isOut ? batch.trim() : undefined,
        booth: isOut ? booth.trim() : undefined,
        note: note.trim() || undefined,
      });
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transaction-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            {isOut ? (
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
            )}
            <div>
              <h2 id="transaction-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
                {isOut ? 'স্টক ইস্যু (বাহির)' : 'স্টক জমা (ভিতর)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isOut
                  ? 'প্রশিক্ষণার্থী বা ওয়ার্কশপ বুথে মালামাল ইস্যু করুন'
                  : 'সাপ্লায়ার বা নতুন ক্রয়কৃত মালামাল স্টোরে জমা করুন'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setActiveMode(TransactionType.IN);
                setError('');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                !isOut
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              + স্টক জমা
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setActiveMode(TransactionType.OUT);
                setError('');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                isOut
                  ? 'bg-white text-amber-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              - স্টক ইস্যু
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Searchable Item Selector */}
          <div ref={itemPickerRef}>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              আইটেম নির্বাচন করুন <span className="text-red-600">*</span>
            </label>

            <button
              type="button"
              onClick={() => setIsItemDropdownOpen((prev) => !prev)}
              aria-expanded={isItemDropdownOpen}
              className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 rounded-lg text-sm text-slate-900 flex items-center justify-between gap-2 text-left focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600 cursor-pointer"
            >
              {selectedItem ? (
                <span className="min-w-0 flex-1 flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">
                    {selectedItem.name}
                    {selectedItem.spec ? ` (${selectedItem.spec})` : ''}
                  </span>
                  <span className="text-xs font-tech tabular-nums text-slate-500 shrink-0">
                    {selectedItem.currentStock} {selectedItem.unit}
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">আইটেম নির্বাচন করুন...</span>
              )}
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  isItemDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isItemDropdownOpen && (
              <div className="mt-1.5 bg-white border border-slate-200 rounded-lg shadow-md overflow-hidden">
                <div className="p-2 border-b border-slate-100 bg-slate-50">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={itemSearchInputRef}
                      type="search"
                      value={itemSearchQuery}
                      onChange={(e) => setItemSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setIsItemDropdownOpen(false);
                        }
                      }}
                      placeholder="আইটেমের নাম, সাইজ বা বারকোড লিখুন..."
                      className="w-full min-h-[38px] pl-8 pr-8 py-1.5 bg-white border border-slate-200 rounded-md text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                    />
                    {itemSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setItemSearchQuery('')}
                        aria-label="সার্চ মুছুন"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      কোনো আইটেম পাওয়া যায়নি
                    </div>
                  ) : (
                    filteredItems.map((item) => {
                      const active = item.id === selectedItemId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedItemId(item.id);
                            setIsItemDropdownOpen(false);
                            setItemSearchQuery('');
                            setError('');
                          }}
                          className={`w-full min-h-[42px] px-3 py-2 text-left flex items-center justify-between gap-2 text-xs sm:text-sm transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-50 text-amber-900 font-semibold'
                              : 'bg-white hover:bg-slate-50 text-slate-900'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">
                              <span>{item.name}</span>
                              {item.spec && (
                                <span className="ml-1.5 text-xs text-slate-500 font-tech">
                                  ({item.spec})
                                </span>
                              )}
                            </div>
                            {item.barcode && (
                              <div className="text-[11px] text-slate-400 font-tech truncate">
                                {item.barcode}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-xs font-tech tabular-nums ${
                                item.currentStock <= 0
                                  ? 'text-red-600 font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              {item.currentStock} {item.unit}
                            </span>
                            {active && <Check className="w-4 h-4 text-amber-600 shrink-0" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Live Stock Preview Strip */}
          {selectedItem && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-tech tabular-nums">
              <div>
                <span className="text-slate-500">বর্তমান মজুদ: </span>
                <strong className="text-slate-900 text-sm">
                  {selectedItem.currentStock} {selectedItem.unit}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">পরবর্তী মজুদ: </span>
                <strong
                  className={`text-sm ${
                    exceedsStock
                      ? 'text-red-700'
                      : isOut
                        ? 'text-amber-800'
                        : 'text-emerald-700'
                  }`}
                >
                  {projectedBalance} {selectedItem.unit}
                </strong>
              </div>
            </div>
          )}

          {/* Quantity */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              পরিমাণ ({selectedItem?.unit || 'একক'}) <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              min="0.01"
              step="any"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setError('');
              }}
              className={`w-full min-h-[44px] px-3.5 py-2 bg-white border rounded-lg text-base font-bold font-tech tabular-nums focus:outline-none focus:ring-1 ${
                exceedsStock
                  ? 'border-red-500 text-red-700 focus:border-red-600 focus:ring-red-600'
                  : 'border-slate-300 text-slate-900 focus:border-amber-600 focus:ring-amber-600'
              }`}
              autoFocus
            />
            {exceedsStock && selectedItem && (
              <p className="mt-1.5 text-xs font-semibold text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  স্টকে সর্বোচ্চ {selectedItem.currentStock} {selectedItem.unit} আছে — এর বেশি ইস্যু করা যাবে না!
                </span>
              </p>
            )}
          </div>

          {!isOut ? (
            /* Stock In Fields */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  সরবরাহকারী
                </label>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="যেমন: ঢাকা হার্ডওয়্যার / লিন্ডে"
                  className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  চালান / মেমো নম্বর
                </label>
                <input
                  type="text"
                  value={challanNo}
                  onChange={(e) => setChallanNo(e.target.value)}
                  placeholder="যেমন: CH-2026-419"
                  className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>
          ) : (
            /* Stock Out Fields */
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    প্রশিক্ষণার্থী / গ্রহীতার নাম <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={traineeName}
                    onChange={(e) => setTraineeName(e.target.value)}
                    placeholder="যেমন: আরিফ হোসেন"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ওয়ার্কশপ বুথ
                  </label>
                  <input
                    type="text"
                    value={booth}
                    onChange={(e) => setBooth(e.target.value)}
                    placeholder="যেমন: বুথ ০৪"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ব্যাচ ও ওয়েল্ডিং পজিশন
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {WELDING_BATCH_PRESETS.map((preset) => {
                    const isSelected = batch.split(/\s*·\s*/).includes(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleBatchPresetClick(preset)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold font-tech border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-slate-900 border-slate-900 text-amber-400'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                  placeholder="যেমন: SMAW · 3G অথবা GTAW · 6G"
                  className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                />
              </div>
            </>
          )}

          {/* Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              নোট / মন্তব্য
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isOut
                  ? 'যেমন: 6G পাইপ রুট পাস অনুশীলন'
                  : 'যেমন: মাসিক ক্রয় / জরুরি স্টক'
              }
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={exceedsStock || !selectedItem || isSubmitting}
              className={`min-h-[42px] px-5 py-2 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isOut
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {isSubmitting
                ? 'সংরক্ষণ হচ্ছে...'
                : isOut
                  ? 'ইস্যু নিশ্চিত করুন'
                  : 'জমা নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
