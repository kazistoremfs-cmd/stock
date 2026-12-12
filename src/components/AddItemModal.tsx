import { X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { COMMON_UNITS, ITEM_CATEGORIES } from '../data/initialData';
import { InventoryItem } from '../types/inventory';

interface AddItemModalProps {
  isOpen: boolean;
  editingItem: InventoryItem | null;
  defaultBarcode?: string;
  defaultCategory?: string;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    spec: string;
    category?: string;
    barcode?: string;
    unit: string;
    initialStock: number;
    minStock: number;
  }) => Promise<void> | void;
}

export function AddItemModal({
  isOpen,
  editingItem,
  defaultBarcode = '',
  defaultCategory = '',
  onClose,
  onSave,
}: AddItemModalProps) {
  const [name, setName] = useState('');
  const [spec, setSpec] = useState('');
  const [category, setCategory] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState('Packet');
  const [initialStock, setInitialStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setName(editingItem.name);
      setSpec(editingItem.spec);
      setCategory(editingItem.category ?? '');
      setBarcode(editingItem.barcode ?? '');
      setUnit(editingItem.unit);
      setInitialStock(String(editingItem.currentStock));
      setMinStock(String(editingItem.minStock));
    } else {
      setName('');
      setSpec('');
      setCategory(defaultCategory);
      setBarcode(defaultBarcode);
      setUnit('Packet');
      setInitialStock('0');
      setMinStock('5');
    }
    setError('');
    setIsSubmitting(false);
    submitLockRef.current = false;
  }, [isOpen, editingItem, defaultBarcode, defaultCategory]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('আইটেমের নাম লিখুন।');
      return;
    }
    const parsedInitial = Number(initialStock);
    const parsedMin = Number(minStock);
    if (Number.isNaN(parsedInitial) || parsedInitial < 0) {
      setError('প্রাথমিক স্টক ০ বা তার বেশি হতে হবে।');
      return;
    }
    if (Number.isNaN(parsedMin) || parsedMin < 0) {
      setError('সর্বনিম্ন সতর্কতা সীমা ০ বা তার বেশি হতে হবে।');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        id: editingItem?.id,
        name: trimmedName,
        spec: spec.trim(),
        category: category.trim(),
        barcode: barcode.trim(),
        unit: unit.trim() || 'Pcs',
        initialStock: parsedInitial,
        minStock: parsedMin,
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
      aria-labelledby="add-item-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="add-item-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              {editingItem ? 'আইটেম তথ্য পরিবর্তন' : 'নতুন আইটেম যোগ করুন'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingItem
                ? 'নাম, স্পেসিফিকেশন ও সর্বনিম্ন স্টক সতর্কতা আপডেট করুন'
                : 'আল জাহিদ টেকনিক্যাল ট্রেনিং সেন্টারের স্টোর রুমে নতুন মালামাল নিবন্ধন করুন'}
            </p>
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

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              আইটেমের নাম <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: Low Hydrogen E7018 / Argon সিলিন্ডার"
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ক্যাটাগরি
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-tech focus:outline-none focus:border-amber-600 cursor-pointer"
              >
                <option value="">নির্বাচন করুন</option>
                {category &&
                  !ITEM_CATEGORIES.includes(category as (typeof ITEM_CATEGORIES)[number]) && (
                    <option value={category}>{category}</option>
                  )}
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                সাইজ / স্পেসিফিকেশন
              </label>
              <input
                type="text"
                value={spec}
                onChange={(e) => setSpec(e.target.value)}
                placeholder="যেমন: 3.2mm × 450mm (5kg)"
                className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-tech focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              বারকোড / কোড (ঐচ্ছিক)
            </label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="যেমন: WS-7018-32"
              className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-tech focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                একক
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-600 cursor-pointer"
              >
                {!COMMON_UNITS.includes(unit) && unit && (
                  <option value={unit}>{unit}</option>
                )}
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {editingItem ? 'বর্তমান স্টক' : 'প্রাথমিক স্টক'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                disabled={Boolean(editingItem)}
                value={initialStock}
                onChange={(e) => setInitialStock(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 bg-white disabled:bg-slate-100 disabled:text-slate-500 border border-slate-300 rounded-lg text-sm text-slate-900 font-tech tabular-nums focus:outline-none focus:border-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                সর্বনিম্ন সীমা
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-tech tabular-nums focus:outline-none focus:border-amber-600"
              />
            </div>
          </div>

          {editingItem && (
            <p className="text-[11px] text-slate-500">
              স্টক পরিবর্তনের জন্য তালিকা থেকে + জমা বা - ইস্যু ব্যবহার করুন।
            </p>
          )}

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
              disabled={isSubmitting}
              className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              {isSubmitting
                ? 'সংরক্ষণ হচ্ছে...'
                : editingItem
                  ? 'আপডেট করুন'
                  : 'আইটেম যোগ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
