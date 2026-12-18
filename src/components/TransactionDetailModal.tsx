import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Edit3, Trash2, X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { WELDING_BATCH_PRESETS } from '../data/initialData';
import { InventoryItem, TransactionLog, TransactionType } from '../types/inventory';

interface TransactionDetailModalProps {
  log: TransactionLog | null;
  currentItem: InventoryItem | null;
  canManage: boolean;
  onClose: () => void;
  onUpdateLog: (
    log: TransactionLog,
    updates: {
      quantity: number;
      supplier?: string;
      challanNo?: string;
      traineeName?: string;
      batch?: string;
      booth?: string;
      note?: string;
    }
  ) => Promise<void>;
  onDeleteLog: (log: TransactionLog) => Promise<void>;
}

export function TransactionDetailModal({
  log,
  currentItem,
  canManage,
  onClose,
  onUpdateLog,
  onDeleteLog,
}: TransactionDetailModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [supplier, setSupplier] = useState('');
  const [challanNo, setChallanNo] = useState('');
  const [traineeName, setTraineeName] = useState('');
  const [batch, setBatch] = useState('');
  const [booth, setBooth] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const lockRef = useRef(false);

  useEffect(() => {
    if (!log) return;
    setIsEditing(false);
    setConfirmingDelete(false);
    setQuantity(String(log.quantity));
    setSupplier(log.supplier ?? '');
    setChallanNo(log.challanNo ?? '');
    setTraineeName(log.traineeName ?? '');
    setBatch(log.batch ?? '');
    setBooth(log.booth ?? '');
    setNote(log.note ?? '');
    setError('');
    setIsSubmitting(false);
    lockRef.current = false;
  }, [log]);

  if (!log) return null;

  const isOut = log.type === TransactionType.OUT;
  const parsedQty = Number(quantity);
  const isValidQty = !Number.isNaN(parsedQty) && parsedQty > 0;

  const stockDelta = isValidQty
    ? isOut
      ? Number((log.quantity - parsedQty).toFixed(3))
      : Number((parsedQty - log.quantity).toFixed(3))
    : 0;

  const projectedStock =
    currentItem !== null && isValidQty
      ? Number((currentItem.currentStock + stockDelta).toFixed(3))
      : null;

  const invalidNegativeStock = projectedStock !== null && projectedStock < 0;

  const formatDateTime = (iso: string) => {
    try {
      const d = new Date(iso);
      const dateStr = d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'long',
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
  };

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

  const handleSaveUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || lockRef.current || isSubmitting) return;

    if (!isValidQty) {
      setError('সঠিক পরিমাণ (০ এর বেশি) লিখুন।');
      return;
    }
    if (invalidNegativeStock && currentItem) {
      setError(
        `অপর্যাপ্ত স্টক! বর্তমান মজুদ ${currentItem.currentStock} ${currentItem.unit} থাকায় পরিমাণ এতটা পরিবর্তন করা যাবে না।`
      );
      return;
    }
    if (isOut && !traineeName.trim() && !batch.trim()) {
      setError('প্রশিক্ষণার্থীর নাম অথবা ব্যাচ উল্লেখ করুন।');
      return;
    }

    lockRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await onUpdateLog(log, {
        quantity: parsedQty,
        supplier: !isOut ? supplier.trim() : undefined,
        challanNo: !isOut ? challanNo.trim() : undefined,
        traineeName: isOut ? traineeName.trim() : undefined,
        batch: isOut ? batch.trim() : undefined,
        booth: isOut ? booth.trim() : undefined,
        note: note.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'আপডেট সংরক্ষণ করা যায়নি।');
    } finally {
      lockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canManage || lockRef.current || isSubmitting) return;
    lockRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await onDeleteLog(log);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেনটি মুছে ফেলা যায়নি।');
    } finally {
      lockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-detail-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {isOut ? (
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="tx-detail-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                {isEditing
                  ? isOut
                    ? 'ইস্যু তথ্য আপডেট'
                    : 'জমা তথ্য আপডেট'
                  : isOut
                    ? 'সম্পূর্ণ ইস্যু ডিটেইলস'
                    : 'সম্পূর্ণ জমা ডিটেইলস'}
              </h2>
              <p className="text-xs text-slate-500 font-tech tabular-nums truncate">
                {formatDateTime(log.timestamp)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {isEditing ? (
          <form onSubmit={handleSaveUpdate} className="p-5 space-y-4 overflow-y-auto">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                {log.itemName}
                {log.itemSpec ? (
                  <span className="ml-1.5 text-xs font-normal text-slate-500 font-tech">
                    ({log.itemSpec})
                  </span>
                ) : null}
              </div>
              <div className="text-xs text-slate-600 font-tech tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  আগের পরিমাণ: {isOut ? '-' : '+'}
                  {log.quantity} {log.unit}
                </span>
                {currentItem && projectedStock !== null && (
                  <span>
                    · আপডেটের পর বর্তমান স্টক:{' '}
                    <strong className={invalidNegativeStock ? 'text-red-700' : 'text-slate-900'}>
                      {projectedStock} {currentItem.unit}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-log-qty"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                পরিমাণ ({log.unit}) <span className="text-red-600">*</span>
              </label>
              <input
                id="edit-log-qty"
                type="number"
                min="0.01"
                step="any"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setError('');
                }}
                className={`w-full min-h-[42px] px-3.5 py-2 bg-white border rounded-lg text-base font-bold font-tech tabular-nums focus:outline-none focus:ring-1 ${
                  invalidNegativeStock
                    ? 'border-red-500 text-red-700 focus:border-red-600 focus:ring-red-600'
                    : 'border-slate-300 text-slate-900 focus:border-amber-600 focus:ring-amber-600'
                }`}
              />
              {invalidNegativeStock && currentItem && (
                <p className="mt-1.5 text-xs font-semibold text-red-700">
                  বর্তমান মজুদ {currentItem.currentStock} {currentItem.unit} থাকায় পরিমাণ এতটা দেওয়া যাবে না।
                </p>
              )}
            </div>

            {!isOut ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-log-supplier"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    সরবরাহকারী
                  </label>
                  <input
                    id="edit-log-supplier"
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="যেমন: ঢাকা হার্ডওয়্যার"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-log-challan"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    চালান / মেমো নম্বর
                  </label>
                  <input
                    id="edit-log-challan"
                    type="text"
                    value={challanNo}
                    onChange={(e) => setChallanNo(e.target.value)}
                    placeholder="যেমন: CH-2026-419"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="edit-log-trainee"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      প্রশিক্ষণার্থী / গ্রহীতার নাম <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="edit-log-trainee"
                      type="text"
                      value={traineeName}
                      onChange={(e) => setTraineeName(e.target.value)}
                      placeholder="যেমন: আরিফ হোসেন"
                      className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-log-booth"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ওয়ার্কশপ বুথ
                    </label>
                    <input
                      id="edit-log-booth"
                      type="text"
                      value={booth}
                      onChange={(e) => setBooth(e.target.value)}
                      placeholder="যেমন: বুথ ০৪"
                      className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="edit-log-batch"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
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
                    id="edit-log-batch"
                    type="text"
                    value={batch}
                    onChange={(e) => setBatch(e.target.value)}
                    placeholder="যেমন: SMAW · 3G অথবা GTAW · 6G"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="edit-log-note"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                নোট / মন্তব্য
              </label>
              <input
                id="edit-log-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="মন্তব্য লিখুন..."
                className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setIsEditing(false);
                  setError('');
                  setQuantity(String(log.quantity));
                  setSupplier(log.supplier ?? '');
                  setChallanNo(log.challanNo ?? '');
                  setTraineeName(log.traineeName ?? '');
                  setBatch(log.batch ?? '');
                  setBooth(log.booth ?? '');
                  setNote(log.note ?? '');
                }}
                className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={invalidNegativeStock || !isValidQty || isSubmitting}
                className="min-h-[40px] px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {isSubmitting ? 'সংরক্ষণ হচ্ছে...' : 'আপডেট সংরক্ষণ'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-4 overflow-y-auto">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Item & Quantity Summary */}
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  {isOut ? 'স্টক ইস্যু (বাহির)' : 'স্টক জমা (ভিতর)'}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 break-words">
                  {log.itemName}
                </h3>
                {log.itemSpec && (
                  <p className="text-xs text-slate-500 font-tech mt-0.5">{log.itemSpec}</p>
                )}
              </div>
              <div className="text-right font-tech tabular-nums shrink-0">
                <div
                  className={`text-xl font-bold ${isOut ? 'text-amber-800' : 'text-emerald-700'}`}
                >
                  {isOut ? '-' : '+'}
                  {log.quantity} <span className="text-xs font-medium">{log.unit}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  লেনদেনের পর স্টক: {log.balanceAfter} {log.unit}
                </p>
              </div>
            </div>

            {/* Structured Details List */}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {isOut ? (
                <>
                  <div>
                    <dt className="text-xs text-slate-500">প্রশিক্ষণার্থী / গ্রহীতা</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {log.traineeName || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">ওয়ার্কশপ বুথ</dt>
                    <dd className="font-semibold text-slate-900 font-tech mt-0.5">
                      {log.booth || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">ব্যাচ / ট্রেড</dt>
                    <dd className="font-semibold text-slate-900 font-tech mt-0.5">
                      {log.batch || '—'}
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <dt className="text-xs text-slate-500">সরবরাহকারী</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">{log.supplier || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">চালান / মেমো নম্বর</dt>
                    <dd className="font-semibold text-slate-900 font-tech mt-0.5">
                      {log.challanNo || '—'}
                    </dd>
                  </div>
                </>
              )}

              <div>
                <dt className="text-xs text-slate-500">বর্তমান লাইভ স্টক</dt>
                <dd className="font-semibold text-slate-900 font-tech tabular-nums mt-0.5">
                  {currentItem ? `${currentItem.currentStock} ${currentItem.unit}` : 'আইটেম পাওয়া যায়নি'}
                </dd>
              </div>

              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">নোট / মন্তব্য</dt>
                <dd className="text-slate-800 mt-0.5 break-words">{log.note || '—'}</dd>
              </div>

              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">এন্ট্রি করেছেন</dt>
                <dd className="text-slate-700 text-xs mt-0.5">{log.performedBy || '—'}</dd>
              </div>
            </dl>

            {/* Inline Delete Confirmation */}
            {confirmingDelete && canManage && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg space-y-2.5">
                <p className="text-xs font-medium text-red-900 leading-relaxed">
                  আপনি কি নিশ্চিতভাবে এই লেনদেনটি মুছে ফেলতে চান?{' '}
                  {isOut
                    ? `মুছলে ${log.quantity} ${log.unit} স্বয়ংক্রিয়ভাবে স্টকে ফেরত যোগ হবে।`
                    : `মুছলে ${log.quantity} ${log.unit} স্টক থেকে বিয়োগ হয়ে সমন্বয় হবে।`}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setConfirmingDelete(false)}
                    className="min-h-[36px] px-3 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md cursor-pointer disabled:opacity-50"
                  >
                    বাতিল
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleConfirmDelete()}
                    className="min-h-[36px] px-3.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, ডিলিট করুন'}
                  </button>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              {canManage ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setConfirmingDelete(true);
                      setError('');
                    }}
                    className="min-h-[40px] px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ডিলিট</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setConfirmingDelete(false);
                      setIsEditing(true);
                      setError('');
                    }}
                    className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>আপডেট</span>
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-500">শুধুমাত্র দেখার অনুমতি</span>
              )}

              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs sm:text-sm font-medium rounded-lg cursor-pointer disabled:opacity-50 ml-auto"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
