import { AlertTriangle, X } from 'lucide-react';
import { InventoryItem } from '../types/inventory';

interface ConfirmDeleteModalProps {
  item: InventoryItem | null;
  onCancel: () => void;
  onConfirm: (item: InventoryItem) => void;
}

export function ConfirmDeleteModal({ item, onCancel, onConfirm }: ConfirmDeleteModalProps) {
  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-5 h-5" />
            <h2 id="delete-modal-title" className="text-base font-bold">
              আইটেম মুছে ফেলুন
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="বন্ধ করুন"
            className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-700 leading-relaxed">
            আপনি কি নিশ্চিতভাবে <strong className="text-slate-900">{item.name}</strong>
            {item.spec ? ` (${item.spec})` : ''} স্টোর তালিকা থেকে মুছে ফেলতে চান?
          </p>
          <p className="text-xs text-slate-500">
            বর্তমান স্টক: <strong className="font-tech">{item.currentStock} {item.unit}</strong>। আগের লেনদেনের ইতিহাস অপরিবর্তিত থাকবে।
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={() => onConfirm(item)}
            className="min-h-[40px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            মুছে ফেলুন
          </button>
        </div>
      </div>
    </div>
  );
}
