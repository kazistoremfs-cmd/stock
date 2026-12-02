import {
  ChevronDown,
  Flame,
  History,
  LogOut,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ActiveTab, SyncStatus } from '../types/inventory';

interface HeaderUser {
  displayName: string;
  email: string;
  photoURL?: string | null;
}

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  user: HeaderUser | null;
  syncStatus: SyncStatus;
  hasSyncUrl: boolean;
  lowStockCount: number;
}

export function Header({
  activeTab,
  onTabChange,
  onOpenSettings,
  onSignOut,
  user,
  syncStatus,
  hasSyncUrl,
  lowStockCount,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const userInitial = (user?.displayName || user?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2.5 sm:gap-5">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <span className="text-[13px] sm:text-base font-bold leading-tight tracking-tight text-slate-900 line-clamp-2 sm:truncate">
            আল জাহিদ টেকনিক্যাল ট্রেনিং সেন্টার
          </span>
        </div>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => onTabChange('stock')}
            className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'stock'
                ? 'border-amber-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>বর্তমান স্টক</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('orders')}
            className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'orders'
                ? 'border-amber-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <ShoppingCart className={`w-4 h-4 ${lowStockCount > 0 ? 'text-red-600' : ''}`} />
            <span>
              অর্ডার লিস্ট
              {lowStockCount > 0 && (
                <span className="ml-1 font-tech tabular-nums text-red-700 font-semibold">
                  ({lowStockCount})
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'border-amber-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <History className="w-4 h-4" />
            <span>লেনদেনের ইতিহাস</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="py-2 border-b-2 border-transparent text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            {syncStatus === SyncStatus.SYNCING ? (
              <RefreshCw className="w-4 h-4 animate-spin text-amber-600" />
            ) : (
              <Settings className="w-4 h-4" />
            )}
            <span>{hasSyncUrl ? 'Google Sheets ও ব্যাকআপ' : 'সেটিংস ও ব্যাকআপ'}</span>
          </button>
        </nav>

        {/* Zone 3: Account Menu */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {user && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="অ্যাকাউন্ট মেনু"
                aria-expanded={menuOpen}
                className="min-h-[40px] px-2 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-400 text-xs font-bold flex items-center justify-center shrink-0">
                    {userInitial}
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-2 z-50">
                  <div className="px-3.5 py-2 border-b border-slate-100 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {user.displayName}
                      </span>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 font-tech truncate">{user.email}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-slate-500" />
                    <span>সেটিংস ও ব্যাকআপ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer font-medium"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>লগআউট করুন</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Tab Switcher (compact single row) */}
      <div className="md:hidden border-t border-slate-100 bg-slate-50 px-3 py-1.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onTabChange('stock')}
          className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'stock'
              ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Package className="w-3.5 h-3.5 shrink-0" />
          <span>স্টক</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('orders')}
          className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'orders'
              ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShoppingCart className={`w-3.5 h-3.5 shrink-0 ${lowStockCount > 0 ? 'text-red-600' : ''}`} />
          <span>
            অর্ডার{lowStockCount > 0 ? ` (${lowStockCount})` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('history')}
          className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'history'
              ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          <span>ইতিহাস</span>
        </button>
      </div>
    </header>
  );
}
