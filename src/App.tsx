import {
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { AlertTriangle, CheckCircle2, Flame, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddItemModal } from './components/AddItemModal';
import { AuthGate } from './components/AuthGate';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { Header } from './components/Header';
import { getLocalDateKey, HistoryTable } from './components/HistoryTable';
import { OrderListView } from './components/OrderListView';
import { SettingsModal } from './components/SettingsModal';
import { StockTable } from './components/StockTable';
import { SummaryCards } from './components/SummaryCards';
import { TransactionModal } from './components/TransactionModal';
import { LEGACY_SAMPLE_ITEM_IDS, LEGACY_SAMPLE_LOG_IDS } from './data/initialData';
import { auth, googleProvider } from './firebase';
import {
  deleteInventoryItem,
  ensureUserProfile,
  purgeLegacySampleRecords,
  recordStockTransaction,
  replaceAllStoreData,
  saveInventoryItem,
  subscribeToStoreData,
} from './services/firestoreInventory';
import { pullFromSheets, pushToSheets } from './services/sheetsSync';
import {
  ActiveTab,
  InventoryItem,
  SyncStatus,
  TransactionLog,
  TransactionType,
} from './types/inventory';
import {
  exportJsonBackup,
  exportLogsCsv,
  exportStockCsv,
  parseJsonBackup,
} from './utils/exportUtils';

const STORAGE_KEYS = {
  ITEMS: 'weldstore_items_v2',
  LOGS: 'weldstore_logs_v2',
  LEGACY_ITEMS: 'weldstore_items_v1',
  LEGACY_SYNC_URL: 'weldstore_sheets_url_v1',
  LEGACY_LAST_SYNC: 'weldstore_last_sync_v1',
};

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const RECENT_AUTH_WINDOW_MS = 15 * 60 * 1000;

function getUserItemsKey(uid: string): string {
  return `weldstore_items_user_${uid}`;
}

function getUserLogsKey(uid: string): string {
  return `weldstore_logs_user_${uid}`;
}

function getUserSyncUrlKey(uid: string): string {
  return `weldstore_sheets_url_user_${uid}`;
}

function getUserLastSyncKey(uid: string): string {
  return `weldstore_last_sync_user_${uid}`;
}

function clearUserLocalCache(uid?: string | null): void {
  try {
    if (uid) {
      localStorage.removeItem(getUserItemsKey(uid));
      localStorage.removeItem(getUserLogsKey(uid));
      localStorage.removeItem(getUserSyncUrlKey(uid));
      localStorage.removeItem(getUserLastSyncKey(uid));
    }
    localStorage.removeItem(STORAGE_KEYS.LEGACY_SYNC_URL);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_LAST_SYNC);
  } catch {
    // Ignore storage errors
  }
}

function isVerifiedGoogleUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return Boolean(user.providerData?.some((p) => p.providerId === 'google.com'));
}

function loadCachedUserItems(uid: string): InventoryItem[] {
  try {
    const raw = localStorage.getItem(getUserItemsKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item: InventoryItem) => !LEGACY_SAMPLE_ITEM_IDS.has(item?.id)
        );
      }
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function loadCachedUserLogs(uid: string): TransactionLog[] {
  try {
    const raw = localStorage.getItem(getUserLogsKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (log: TransactionLog) =>
            !LEGACY_SAMPLE_LOG_IDS.has(log?.id) && !LEGACY_SAMPLE_ITEM_IDS.has(log?.itemId)
        );
      }
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function clearLegacySeedStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.ITEMS);
    localStorage.removeItem(STORAGE_KEYS.LOGS);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_ITEMS);
  } catch {
    // Ignore storage errors
  }
}

interface ToastState {
  id: number;
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  // Authentication State
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Store Data
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [logs, setLogs] = useState<TransactionLog[]>([]);
  const [webAppUrl, setWebAppUrl] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(SyncStatus.CONNECTED);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState<ActiveTab>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');

  // Modals
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [pendingBarcode, setPendingBarcode] = useState('');
  const [deletingItem, setDeletingItem] = useState<InventoryItem | null>(null);
  const [transactionModal, setTransactionModal] = useState<{
    isOpen: boolean;
    mode: TransactionType;
    item: InventoryItem | null;
  }>({
    isOpen: false,
    mode: TransactionType.IN,
    item: null,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  if (fatalError) {
    throw fatalError;
  }

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCurrentUser(null);
        setItems([]);
        setLogs([]);
        setWebAppUrl('');
        setLastSyncedAt(null);
        setAuthReady(true);
        return;
      }

      if (!isVerifiedGoogleUser(user)) {
        await signOut(auth).catch(() => {});
        clearUserLocalCache(user.uid);
        setCurrentUser(null);
        setItems([]);
        setLogs([]);
        setWebAppUrl('');
        setLastSyncedAt(null);
        setAuthError('শুধুমাত্র যাচাইকৃত জিমেইল (Google) অ্যাকাউন্টেই প্রবেশাধিকার রয়েছে।');
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setCurrentUser(user);
      setItems(loadCachedUserItems(user.uid));
      setLogs(loadCachedUserLogs(user.uid));
      try {
        setWebAppUrl(localStorage.getItem(getUserSyncUrlKey(user.uid)) || '');
        setLastSyncedAt(localStorage.getItem(getUserLastSyncKey(user.uid)));
      } catch {
        setWebAppUrl('');
        setLastSyncedAt(null);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // Automatic Inactivity Auto-Logout (30 minutes)
  useEffect(() => {
    if (!authReady || !currentUser) return;

    let timerId: number | null = null;
    const activeUid = currentUser.uid;

    const resetInactivityTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      timerId = window.setTimeout(async () => {
        setIsAddItemOpen(false);
        setEditingItem(null);
        setDeletingItem(null);
        setTransactionModal({ isOpen: false, mode: TransactionType.IN, item: null });
        setIsSettingsOpen(false);
        clearUserLocalCache(activeUid);
        await signOut(auth).catch(() => {});
        setAuthError('নিরাপত্তার স্বার্থে দীর্ঘ সময় নিষ্ক্রিয় থাকায় স্বয়ংক্রিয়ভাবে লগআউট হয়েছে।');
      }, INACTIVITY_TIMEOUT_MS);
    };

    resetInactivityTimer();
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    for (const evt of events) {
      window.addEventListener(evt, resetInactivityTimer, { passive: true });
    }

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      for (const evt of events) {
        window.removeEventListener(evt, resetInactivityTimer);
      }
    };
  }, [authReady, currentUser]);

  // Firestore Profile Verification & Real-Time Store Subscription (only when authenticated)
  useEffect(() => {
    if (!authReady || !currentUser || !currentUser.emailVerified) return;

    let active = true;
    let unsubscribeStore: (() => void) | null = null;

    setSyncStatus(SyncStatus.SYNCING);

    ensureUserProfile(currentUser)
      .then(async ({ isNewAccount }) => {
        if (!active) return;

        clearLegacySeedStorage();
        if (!isNewAccount) {
          await purgeLegacySampleRecords(currentUser.uid);
        }

        if (!active) return;

        unsubscribeStore = subscribeToStoreData(
          currentUser.uid,
          (nextItems) => {
            if (!active) return;
            setItems(nextItems);
            try {
              localStorage.setItem(getUserItemsKey(currentUser.uid), JSON.stringify(nextItems));
            } catch {
              // Ignore quota errors
            }
            setSyncStatus(SyncStatus.CONNECTED);
          },
          (nextLogs) => {
            if (!active) return;
            setLogs(nextLogs);
            try {
              localStorage.setItem(getUserLogsKey(currentUser.uid), JSON.stringify(nextLogs));
            } catch {
              // Ignore quota errors
            }
          },
          (err) => {
            if (!active) return;
            setFatalError(err);
          }
        );
      })
      .catch((err) => {
        if (!active) return;
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      });

    return () => {
      active = false;
      if (unsubscribeStore) {
        unsubscribeStore();
      }
    };
  }, [authReady, currentUser]);

  // Google Sign-In handler
  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (!isVerifiedGoogleUser(result.user)) {
        await signOut(auth);
        setAuthError('শুধুমাত্র যাচাইকৃত জিমেইল (Google) অ্যাকাউন্ট অনুমোদিত।');
        return;
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('লগইন পপআপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('ব্রাউজার পপআপ ব্লক করেছে। অনুগ্রহ করে পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('ইন্টারনেট সংযোগ পাওয়া যায়নি। নেটওয়ার্ক পরীক্ষা করে আবার চেষ্টা করুন।');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `ডোমেইনটি (${window.location.hostname}) Firebase Authentication-এর Authorized domains-এ যোগ করা নেই।`
        );
      } else {
        setAuthError('জিমেইল লগইন সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  // Sign-Out handler (wipes local cache for device privacy)
  const handleSignOut = async () => {
    try {
      const uid = currentUser?.uid;
      setIsAddItemOpen(false);
      setEditingItem(null);
      setDeletingItem(null);
      setTransactionModal({ isOpen: false, mode: TransactionType.IN, item: null });
      setIsSettingsOpen(false);
      clearUserLocalCache(uid);
      setItems([]);
      setLogs([]);
      setWebAppUrl('');
      setLastSyncedAt(null);
      await signOut(auth);
      showToast('success', 'সফলভাবে সুরক্ষিত লগআউট হয়েছেন।');
    } catch {
      showToast('error', 'লগআউট করতে সমস্যা হয়েছে।');
    }
  };

  // Require fresh Google verification before bulk data replacement
  const verifyRecentSession = useCallback(async (user: User) => {
    const lastSignInMs = user.metadata?.lastSignInTime
      ? new Date(user.metadata.lastSignInTime).getTime()
      : 0;
    if (lastSignInMs && Date.now() - lastSignInMs <= RECENT_AUTH_WINDOW_MS) {
      return;
    }
    try {
      const reauth = await reauthenticateWithPopup(user, googleProvider);
      if (reauth.user.uid !== user.uid || !isVerifiedGoogleUser(reauth.user)) {
        throw new Error('অ্যাকাউন্ট যাচাইকরণ মেলেনি।');
      }
    } catch {
      throw new Error('এই গুরুত্বপূর্ণ পরিবর্তনের জন্য পুনরায় জিমেইল যাচাইকরণ প্রয়োজন।');
    }
  }, []);

  // Helper to push state to optional Google Sheets
  const syncPush = useCallback(
    async (nextItems: InventoryItem[], nextLogs: TransactionLog[], silent = false) => {
      if (!webAppUrl || !currentUser) {
        return;
      }
      setSyncStatus(SyncStatus.SYNCING);
      try {
        const res = await pushToSheets(webAppUrl, nextItems, nextLogs);
        const timestamp = res.serverTime || new Date().toISOString();
        setLastSyncedAt(timestamp);
        localStorage.setItem(getUserLastSyncKey(currentUser.uid), timestamp);
        setSyncStatus(SyncStatus.CONNECTED);
        if (!silent) {
          showToast('success', 'Google Sheets-এ সফলভাবে সিঙ্ক হয়েছে।');
        }
      } catch (err) {
        setSyncStatus(SyncStatus.ERROR);
        const msg =
          err instanceof Error
            ? err.message
            : 'Google Sheets সিঙ্ক ব্যর্থ হয়েছে (ক্লাউড সংরক্ষিত)।';
        if (!silent) {
          showToast('error', msg);
        }
        throw err;
      }
    },
    [webAppUrl, currentUser, showToast]
  );

  // Helper to pull state from optional Google Sheets into Firestore
  const syncPull = useCallback(async () => {
    if (!webAppUrl || !currentUser) {
      return;
    }
    await verifyRecentSession(currentUser);
    setSyncStatus(SyncStatus.SYNCING);
    try {
      const res = await pullFromSheets(webAppUrl);
      if (res.items.length > 0 || res.logs.length > 0) {
        await replaceAllStoreData(currentUser.uid, items, logs, res.items, res.logs);
      }
      const timestamp = res.serverTime || new Date().toISOString();
      setLastSyncedAt(timestamp);
      localStorage.setItem(getUserLastSyncKey(currentUser.uid), timestamp);
      setSyncStatus(SyncStatus.CONNECTED);
    } catch (err) {
      setSyncStatus(SyncStatus.ERROR);
      throw err;
    }
  }, [webAppUrl, currentUser, items, logs, verifyRecentSession]);

  // Dashboard Metrics
  const summaryStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    let lowStockCount = 0;
    for (const item of items) {
      if (item.currentStock <= item.minStock) {
        lowStockCount += 1;
      }
    }

    let todayInCount = 0;
    let todayInEntries = 0;
    let todayOutCount = 0;
    let todayOutEntries = 0;

    for (const log of logs) {
      const logDate = new Date(log.timestamp).toDateString();
      if (logDate === todayStr) {
        if (log.type === TransactionType.IN) {
          todayInCount += log.quantity;
          todayInEntries += 1;
        } else {
          todayOutCount += log.quantity;
          todayOutEntries += 1;
        }
      }
    }

    return {
      totalItems: items.length,
      lowStockCount,
      todayInCount,
      todayInEntries,
      todayOutCount,
      todayOutEntries,
    };
  }, [items, logs]);

  // Filtered Stock Items
  const lowStockItems = useMemo(
    () => items.filter((item) => item.currentStock <= item.minStock),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && (item.category ?? '') !== categoryFilter) return false;
      if (lowStockOnly && item.currentStock > item.minStock) return false;
      if (!q) return true;
      const haystack = `${item.name} ${item.spec} ${item.category ?? ''} ${item.unit} ${item.barcode ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, searchQuery, categoryFilter, lowStockOnly]);

  // Handlers
  const handleSaveItem = async (data: {
    id?: string;
    name: string;
    spec: string;
    category?: string;
    barcode?: string;
    unit: string;
    initialStock: number;
    minStock: number;
  }) => {
    if (!currentUser) return;
    try {
      await saveInventoryItem(currentUser.uid, data);
      setIsAddItemOpen(false);
      setEditingItem(null);
      setPendingBarcode('');
      showToast(
        'success',
        data.id ? `"${data.name}" তথ্য আপডেট হয়েছে।` : `নতুন আইটেম "${data.name}" যোগ করা হয়েছে।`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আইটেম সেভ করা যায়নি।');
    }
  };

  const handleConfirmDelete = async (target: InventoryItem) => {
    if (!currentUser) return;
    try {
      await deleteInventoryItem(currentUser.uid, target.id);
      setDeletingItem(null);
      showToast('success', `"${target.name}" মুছে ফেলা হয়েছে।`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আইটেম মুছে ফেলা যায়নি।');
    }
  };

  const handleTransactionSubmit = async (payload: {
    type: TransactionType;
    itemId: string;
    quantity: number;
    supplier?: string;
    challanNo?: string;
    traineeName?: string;
    batch?: string;
    booth?: string;
    note?: string;
  }) => {
    if (!currentUser) return;
    try {
      const res = await recordStockTransaction(currentUser.uid, payload);
      setTransactionModal((prev) => ({ ...prev, isOpen: false }));
      showToast(
        'success',
        res.isOut
          ? `${res.itemName}: -${res.quantity} ${res.unit} ইস্যু সম্পন্ন।`
          : `${res.itemName}: +${res.quantity} ${res.unit} জমা সম্পন্ন।`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'লেনদেন সম্পন্ন হয়নি।');
    }
  };

  const handleSaveWebAppUrl = (url: string) => {
    if (!currentUser) return;
    setWebAppUrl(url);
    if (url) {
      localStorage.setItem(getUserSyncUrlKey(currentUser.uid), url);
    } else {
      localStorage.removeItem(getUserSyncUrlKey(currentUser.uid));
      localStorage.removeItem(getUserLastSyncKey(currentUser.uid));
      setLastSyncedAt(null);
    }
  };

  const handleManualSyncNow = async () => {
    if (!webAppUrl) {
      setIsSettingsOpen(true);
      return;
    }
    try {
      await syncPush(items, logs, false);
    } catch {
      // Toast already handled inside syncPush
    }
  };

  const handleRestoreJson = async (fileText: string) => {
    if (!currentUser) return;
    try {
      const parsed = parseJsonBackup(fileText);
      await verifyRecentSession(currentUser);
      await replaceAllStoreData(currentUser.uid, items, logs, parsed.items, parsed.logs);
      showToast('success', 'JSON ব্যাকআপ সফলভাবে রিস্টোর হয়েছে।');
      if (webAppUrl) {
        syncPush(parsed.items, parsed.logs, true).catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JSON ব্যাকআপ রিস্টোর করা যায়নি।';
      showToast('error', msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleClearAllStoreData = async () => {
    if (!currentUser) return;
    try {
      await verifyRecentSession(currentUser);
      await replaceAllStoreData(currentUser.uid, items, logs, [], []);
      try {
        localStorage.removeItem(getUserItemsKey(currentUser.uid));
        localStorage.removeItem(getUserLogsKey(currentUser.uid));
      } catch {
        // Ignore storage errors
      }
      showToast('success', 'সকল স্টক ও লগ সফলভাবে মুছে ফেলা হয়েছে।');
      if (webAppUrl) {
        syncPush([], [], true).catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'স্টক ডেটা মুছে ফেলা যায়নি।';
      showToast('error', msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  // Loading Screen during Firebase Auth check
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-4 gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center animate-pulse">
          <Flame className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-slate-600">নিরাপত্তা যাচাই হচ্ছে...</p>
      </div>
    );
  }

  // Auth Gate when signed out
  if (!currentUser) {
    return (
      <AuthGate
        onSignInWithGoogle={handleGoogleSignIn}
        isLoading={authLoading}
        errorMessage={authError}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-900 overflow-x-clip">
      <Header
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'history') {
            setHistoryTypeFilter('ALL');
            setHistoryDateFrom('');
            setHistoryDateTo('');
          }
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onSignOut={() => void handleSignOut()}
        user={{
          displayName: currentUser.displayName || currentUser.email?.split('@')[0] || 'স্টোর',
          email: currentUser.email || '',
          photoURL: currentUser.photoURL,
        }}
        syncStatus={syncStatus}
        hasSyncUrl={Boolean(webAppUrl)}
        lowStockCount={lowStockItems.length}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">
        <SummaryCards
          totalItems={summaryStats.totalItems}
          lowStockCount={summaryStats.lowStockCount}
          todayInCount={summaryStats.todayInCount}
          todayInEntries={summaryStats.todayInEntries}
          todayOutCount={summaryStats.todayOutCount}
          todayOutEntries={summaryStats.todayOutEntries}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          hasSyncUrl={Boolean(webAppUrl)}
          onSyncNow={handleManualSyncNow}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onShowAllStock={() => {
            setActiveTab('stock');
            setSearchQuery('');
            setCategoryFilter('ALL');
            setLowStockOnly(false);
          }}
          onFilterLowStock={() => {
            setActiveTab('stock');
            setLowStockOnly((prev) => !prev);
          }}
          onShowTodayIn={() => {
            const todayKey = getLocalDateKey();
            setActiveTab('history');
            setHistoryTypeFilter(TransactionType.IN);
            setHistoryDateFrom(todayKey);
            setHistoryDateTo(todayKey);
          }}
          onShowTodayOut={() => {
            const todayKey = getLocalDateKey();
            setActiveTab('history');
            setHistoryTypeFilter(TransactionType.OUT);
            setHistoryDateFrom(todayKey);
            setHistoryDateTo(todayKey);
          }}
          onQuickStockIn={() =>
            setTransactionModal({
              isOpen: true,
              mode: TransactionType.IN,
              item: items[0] ?? null,
            })
          }
          onQuickStockOut={() =>
            setTransactionModal({
              isOpen: true,
              mode: TransactionType.OUT,
              item: items.find((i) => i.currentStock > 0) ?? items[0] ?? null,
            })
          }
        />

        {activeTab === 'stock' ? (
          <StockTable
            items={filteredItems}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            categoryFilter={categoryFilter}
            onCategoryFilterChange={setCategoryFilter}
            lowStockOnly={lowStockOnly}
            lowStockCount={lowStockItems.length}
            onToggleLowStockOnly={() => setLowStockOnly((prev) => !prev)}
            onOpenOrderList={() => setActiveTab('orders')}
            onStockIn={(item) =>
              setTransactionModal({
                isOpen: true,
                mode: TransactionType.IN,
                item,
              })
            }
            onStockOut={(item) =>
              setTransactionModal({
                isOpen: true,
                mode: TransactionType.OUT,
                item,
              })
            }
            onEditItem={(item) => {
              setEditingItem(item);
              setPendingBarcode('');
              setIsAddItemOpen(true);
            }}
            onDeleteItem={(item) => setDeletingItem(item)}
            onOpenAddItem={() => {
              setEditingItem(null);
              setPendingBarcode(searchQuery.trim());
              setIsAddItemOpen(true);
            }}
            onClearFilters={() => {
              setSearchQuery('');
              setCategoryFilter('ALL');
              setLowStockOnly(false);
            }}
          />
        ) : activeTab === 'orders' ? (
          <OrderListView
            lowStockItems={lowStockItems}
            onGoToStock={() => {
              setActiveTab('stock');
              setSearchQuery('');
              setLowStockOnly(false);
            }}
          />
        ) : (
          <HistoryTable
            logs={logs}
            typeFilter={historyTypeFilter}
            onTypeFilterChange={setHistoryTypeFilter}
            dateFrom={historyDateFrom}
            dateTo={historyDateTo}
            onDateFromChange={setHistoryDateFrom}
            onDateToChange={setHistoryDateTo}
            onSelectToday={() => {
              const todayKey = getLocalDateKey();
              if (historyDateFrom === todayKey && historyDateTo === todayKey) {
                setHistoryDateFrom('');
                setHistoryDateTo('');
              } else {
                setHistoryDateFrom(todayKey);
                setHistoryDateTo(todayKey);
              }
            }}
            onResetFilters={() => {
              setHistoryTypeFilter('ALL');
              setHistoryDateFrom('');
              setHistoryDateTo('');
            }}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-22 sm:pb-16 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>আল জাহিদ টেকনিক্যাল ট্রেনিং সেন্টার — স্টোর রুম ইনভেন্টরি ও স্টক ম্যানেজমেন্ট</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => exportStockCsv(items)}
              className="hover:text-slate-900 underline underline-offset-2 cursor-pointer"
            >
              স্টক CSV ডাউনলোড
            </button>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="hover:text-slate-900 underline underline-offset-2 cursor-pointer"
            >
              সেটিংস ও ব্যাকআপ
            </button>
          </div>
        </div>
      </footer>

      {/* Bottom Circular Add Item Button */}
      <button
        type="button"
        onClick={() => {
          setEditingItem(null);
          setPendingBarcode('');
          setIsAddItemOpen(true);
        }}
        aria-label="নতুন আইটেম যোগ করুন"
        title="নতুন আইটেম"
        className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-40 w-14 h-14 rounded-full bg-slate-900 hover:bg-slate-800 active:scale-95 text-amber-400 shadow-lg border border-slate-800 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Modals */}
      <AddItemModal
        isOpen={isAddItemOpen}
        editingItem={editingItem}
        defaultBarcode={pendingBarcode}
        defaultCategory={categoryFilter !== 'ALL' ? categoryFilter : ''}
        onClose={() => {
          setIsAddItemOpen(false);
          setEditingItem(null);
          setPendingBarcode('');
        }}
        onSave={(data) => void handleSaveItem(data)}
      />

      <TransactionModal
        isOpen={transactionModal.isOpen}
        mode={transactionModal.mode}
        items={items}
        preselectedItem={transactionModal.item}
        onClose={() => setTransactionModal((prev) => ({ ...prev, isOpen: false }))}
        onSubmit={(payload) => void handleTransactionSubmit(payload)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        webAppUrl={webAppUrl}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        onSaveWebAppUrl={handleSaveWebAppUrl}
        onPushToSheets={() => syncPush(items, logs, false)}
        onPullFromSheets={syncPull}
        onExportStockCsv={() => exportStockCsv(items)}
        onExportLogsCsv={() => exportLogsCsv(logs)}
        onBackupJson={() => exportJsonBackup(items, logs)}
        onRestoreJson={handleRestoreJson}
        onClearAllData={handleClearAllStoreData}
        userEmail={currentUser.email}
        userName={currentUser.displayName}
        onSignOut={() => void handleSignOut()}
      />

      <ConfirmDeleteModal
        item={deletingItem}
        onCancel={() => setDeletingItem(null)}
        onConfirm={(target) => void handleConfirmDelete(target)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-22 sm:bottom-24 left-3 right-3 sm:left-auto sm:right-6 z-50 sm:max-w-sm px-4 py-3 rounded-xl shadow-lg border flex items-center gap-2.5 text-xs sm:text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-slate-900 border-slate-800 text-white'
              : 'bg-red-700 border-red-800 text-white'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
