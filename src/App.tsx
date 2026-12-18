import {
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { AlertTriangle, CheckCircle2, Flame, Plus, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddItemModal } from './components/AddItemModal';
import { AuthGate } from './components/AuthGate';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { Header } from './components/Header';
import { getLocalDateKey, HistoryTable } from './components/HistoryTable';
import { OrderListView } from './components/OrderListView';
import { SettingsModal } from './components/SettingsModal';
import { StockTable, UNCATEGORIZED_FILTER } from './components/StockTable';
import { SummaryCards } from './components/SummaryCards';
import { ProductDetailModal } from './components/ProductDetailModal';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { TransactionModal } from './components/TransactionModal';
import { LEGACY_SAMPLE_ITEM_IDS, LEGACY_SAMPLE_LOG_IDS } from './data/initialData';
import { auth, googleProvider } from './firebase';
import {
  acceptStoreInvite,
  createStoreInvite,
  deleteInventoryItem,
  ensureUserProfile,
  markAlZahidSeedCompleted,
  migratePlateCategoryToElectrodeRodIfNeeded,
  purgeLegacySampleRecords,
  recordStockTransaction,
  replaceAllStoreData,
  revertTransactionLog,
  revokeOrLeaveStoreAccess,
  saveInventoryItem,
  seedAlZahidStoreIfNeeded,
  subscribeToStoreData,
  subscribeToTeamAccess,
  updateTransactionLog,
} from './services/firestoreInventory';
import { pullFromSheets, pushToSheets } from './services/sheetsSync';
import {
  ActiveTab,
  InventoryItem,
  StoreInvite,
  StoreMember,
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

  // Shared Store / Co-Manager State
  const [ownedInvites, setOwnedInvites] = useState<StoreInvite[]>([]);
  const [receivedInvites, setReceivedInvites] = useState<StoreInvite[]>([]);
  const [storeMembers, setStoreMembers] = useState<StoreMember[]>([]);
  const [preferPersonalStore, setPreferPersonalStore] = useState(false);
  const [inviteActionLoading, setInviteActionLoading] = useState(false);
  const [teamRulesUnavailable, setTeamRulesUnavailable] = useState(false);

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
  const [selectedProduct, setSelectedProduct] = useState<InventoryItem | null>(null);
  const [selectedLog, setSelectedLog] = useState<TransactionLog | null>(null);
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

  const saveSubmittingRef = useRef(false);
  const txSubmittingRef = useRef(false);
  const logMutationRef = useRef(false);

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
        setOwnedInvites([]);
        setReceivedInvites([]);
        setStoreMembers([]);
        setPreferPersonalStore(false);
        setTeamRulesUnavailable(false);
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
        setOwnedInvites([]);
        setReceivedInvites([]);
        setStoreMembers([]);
        setPreferPersonalStore(false);
        setTeamRulesUnavailable(false);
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

  const pendingInvite = useMemo(
    () => receivedInvites.find((inv) => inv.status === 'pending') ?? null,
    [receivedInvites]
  );

  const acceptedSharedInvite = useMemo(
    () => receivedInvites.find((inv) => inv.status === 'accepted') ?? null,
    [receivedInvites]
  );

  const storeOwnerId = useMemo(() => {
    if (!currentUser) return '';
    if (preferPersonalStore || !acceptedSharedInvite) {
      return currentUser.uid;
    }
    return acceptedSharedInvite.ownerId;
  }, [currentUser, preferPersonalStore, acceptedSharedInvite]);

  const isStoreOwner = !currentUser || storeOwnerId === currentUser.uid;
  const ownedInvite = ownedInvites[0] ?? null;
  const activeStoreMember = storeMembers[0] ?? null;

  // Profile Verification & Team Access Subscription (only when authenticated)
  useEffect(() => {
    if (!authReady || !currentUser || !currentUser.emailVerified) return;

    let active = true;
    let unsubscribeTeam: (() => void) | null = null;

    ensureUserProfile(currentUser)
      .then(async ({ isNewAccount }) => {
        if (!active) return;

        clearLegacySeedStorage();
        if (!isNewAccount) {
          await purgeLegacySampleRecords(currentUser.uid);
        }

        if (!active) return;

        unsubscribeTeam = subscribeToTeamAccess(
          currentUser.uid,
          currentUser.email || '',
          (invites) => {
            if (!active) return;
            setTeamRulesUnavailable(false);
            setOwnedInvites(invites);
          },
          (invites) => {
            if (!active) return;
            setTeamRulesUnavailable(false);
            setReceivedInvites(invites);
          },
          (members) => {
            if (!active) return;
            setTeamRulesUnavailable(false);
            setStoreMembers(members);
          },
          (err) => {
            if (!active) return;
            if (err.message.includes('Missing or insufficient permissions')) {
              setTeamRulesUnavailable(true);
              return;
            }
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
      if (unsubscribeTeam) {
        unsubscribeTeam();
      }
    };
  }, [authReady, currentUser]);

  // Real-Time Store Subscription for active store (Owner or Co-Manager)
  useEffect(() => {
    if (!authReady || !currentUser || !currentUser.emailVerified || !storeOwnerId) return;

    let active = true;
    setSyncStatus(SyncStatus.SYNCING);
    setItems(loadCachedUserItems(storeOwnerId));
    setLogs(loadCachedUserLogs(storeOwnerId));

    const unsubscribeStore = subscribeToStoreData(
      storeOwnerId,
      (nextItems) => {
        if (!active) return;
        setItems(nextItems);
        try {
          localStorage.setItem(getUserItemsKey(storeOwnerId), JSON.stringify(nextItems));
        } catch {
          // Ignore quota errors
        }
        setSyncStatus(SyncStatus.CONNECTED);
      },
      (nextLogs) => {
        if (!active) return;
        setLogs(nextLogs);
        try {
          localStorage.setItem(getUserLogsKey(storeOwnerId), JSON.stringify(nextLogs));
        } catch {
          // Ignore quota errors
        }
      },
      (err) => {
        if (!active) return;
        if (
          storeOwnerId !== currentUser.uid &&
          err.message.includes('Missing or insufficient permissions')
        ) {
          setPreferPersonalStore(true);
          showToast('error', 'যৌথ স্টোরের অ্যাক্সেস বাতিল হয়েছে। নিজের স্টোরে ফিরে আসা হয়েছে।');
          return;
        }
        setFatalError(err);
      }
    );

    if (storeOwnerId === currentUser.uid) {
      seedAlZahidStoreIfNeeded(
        storeOwnerId,
        currentUser.displayName || currentUser.email || undefined
      )
        .then(async (addedCount) => {
          if (active && addedCount > 0) {
            showToast(
              'success',
              `PDF তালিকা থেকে ${addedCount}টি প্রোডাক্ট ক্যাটাগরি ও সর্বনিম্ন স্টক ২ সহ যুক্ত করা হয়েছে।`
            );
          }
          const migratedCount = await migratePlateCategoryToElectrodeRodIfNeeded(storeOwnerId);
          if (active && migratedCount > 0) {
            showToast(
              'success',
              `${migratedCount}টি PLATE প্রোডাক্ট "ইলেক্ট্রোড রড" ক্যাটাগরিতে স্থানান্তর করা হয়েছে।`
            );
          }
        })
        .catch(() => {
          // Non-fatal if offline or transient; will retry on next load
        });
    }

    return () => {
      active = false;
      unsubscribeStore();
    };
  }, [authReady, currentUser, storeOwnerId, showToast]);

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
      if (!webAppUrl || !currentUser || !isStoreOwner) {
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
    [webAppUrl, currentUser, isStoreOwner, showToast]
  );

  // Helper to pull state from optional Google Sheets into Firestore
  const syncPull = useCallback(async () => {
    if (!webAppUrl || !currentUser || !isStoreOwner) {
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
  }, [webAppUrl, currentUser, isStoreOwner, items, logs, verifyRecentSession]);

  // Dashboard Metrics
  const summaryStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    let lowStockCount = 0;
    for (const item of items) {
      const isTools = (item.category ?? '').toUpperCase() === 'TOOLS';
      if (!isTools && item.currentStock <= item.minStock) {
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
    () =>
      items.filter(
        (item) => (item.category ?? '').toUpperCase() !== 'TOOLS' && item.currentStock <= item.minStock
      ),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const trimmedCat = (item.category ?? '').trim();
      if (categoryFilter === UNCATEGORIZED_FILTER) {
        if (trimmedCat !== '') return false;
      } else if (categoryFilter !== 'ALL' && trimmedCat !== categoryFilter) {
        return false;
      }
      if (
        lowStockOnly &&
        ((item.category ?? '').toUpperCase() === 'TOOLS' || item.currentStock > item.minStock)
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.name} ${item.spec} ${item.category ?? ''} ${item.unit} ${item.barcode ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, searchQuery, categoryFilter, lowStockOnly]);

  // Handlers
  const actorLabel = currentUser?.displayName || currentUser?.email || undefined;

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
    if (!currentUser || !storeOwnerId) return;
    if (data.id && !isStoreOwner) return;
    if (saveSubmittingRef.current) return;
    saveSubmittingRef.current = true;
    try {
      await saveInventoryItem(storeOwnerId, { ...data, performedBy: actorLabel });
      setIsAddItemOpen(false);
      setEditingItem(null);
      setPendingBarcode('');
      showToast(
        'success',
        data.id ? `"${data.name}" তথ্য আপডেট হয়েছে।` : `নতুন আইটেম "${data.name}" যোগ করা হয়েছে।`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আইটেম সেভ করা যায়নি।');
    } finally {
      saveSubmittingRef.current = false;
    }
  };

  const handleConfirmDelete = async (target: InventoryItem) => {
    if (!currentUser || !isStoreOwner) return;
    try {
      await deleteInventoryItem(storeOwnerId, target.id);
      setDeletingItem(null);
      showToast('success', `"${target.name}" মুছে ফেলা হয়েছে।`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আইটেম মুছে ফেলা যায়নি।');
    }
  };

  const handleUpdateLog = async (
    target: TransactionLog,
    updates: {
      quantity: number;
      supplier?: string;
      challanNo?: string;
      traineeName?: string;
      batch?: string;
      booth?: string;
      note?: string;
    }
  ) => {
    if (!currentUser || !storeOwnerId || !isStoreOwner) return;
    if (logMutationRef.current) return;
    logMutationRef.current = true;
    try {
      const res = await updateTransactionLog(storeOwnerId, target, updates);
      setSelectedLog(null);
      if (res.itemUpdated && res.stockDelta !== 0) {
        showToast(
          'success',
          `${res.itemName} আপডেট হয়েছে (স্টক ${res.stockDelta > 0 ? `+${res.stockDelta}` : res.stockDelta} ${res.unit} সমন্বয়)।`
        );
      } else {
        showToast('success', `${res.itemName} এর লেনদেন তথ্য আপডেট হয়েছে।`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'লেনদেন আপডেট করা যায়নি।');
      throw err;
    } finally {
      logMutationRef.current = false;
    }
  };

  const handleDeleteLogFromDetail = async (target: TransactionLog) => {
    if (!currentUser || !storeOwnerId || !isStoreOwner) return;
    if (logMutationRef.current) return;
    logMutationRef.current = true;
    try {
      const res = await revertTransactionLog(storeOwnerId, target);
      setSelectedLog(null);
      if (res.itemUpdated) {
        const msg =
          res.delta > 0
            ? `${res.itemName}: +${res.delta} ${res.unit} স্টকে ফেরত যোগ হয়েছে ও লগ মুছে ফেলা হয়েছে।`
            : `${res.itemName}: ${Math.abs(res.delta)} ${res.unit} স্টক থেকে সমন্বয় করে লগ মুছে ফেলা হয়েছে।`;
        showToast('success', msg);
      } else {
        showToast('success', `${res.itemName} এর লগটি মুছে ফেলা হয়েছে।`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'লেনদেন মুছে স্টক সমন্বয় করা যায়নি।');
      throw err;
    } finally {
      logMutationRef.current = false;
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
    if (!currentUser || !storeOwnerId) return;
    if (txSubmittingRef.current) return;
    txSubmittingRef.current = true;
    try {
      const res = await recordStockTransaction(storeOwnerId, {
        ...payload,
        performedBy: actorLabel,
      });
      setTransactionModal((prev) => ({ ...prev, isOpen: false }));
      showToast(
        'success',
        res.isOut
          ? `${res.itemName}: -${res.quantity} ${res.unit} ইস্যু সম্পন্ন।`
          : `${res.itemName}: +${res.quantity} ${res.unit} জমা সম্পন্ন।`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'লেনদেন সম্পন্ন হয়নি।');
    } finally {
      txSubmittingRef.current = false;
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
    if (!currentUser || !isStoreOwner) return;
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
    if (!currentUser || !isStoreOwner) return;
    try {
      await verifyRecentSession(currentUser);
      await replaceAllStoreData(currentUser.uid, items, logs, [], []);
      markAlZahidSeedCompleted(currentUser.uid);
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

  const handleAcceptInvite = async (invite: StoreInvite) => {
    if (!currentUser) return;
    setInviteActionLoading(true);
    try {
      await acceptStoreInvite(currentUser, invite);
      setPreferPersonalStore(false);
      showToast('success', 'যৌথ স্টোরে সফলভাবে যুক্ত হয়েছেন!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আমন্ত্রণ গ্রহণ করা যায়নি।');
    } finally {
      setInviteActionLoading(false);
    }
  };

  const handleDeclineOrRevokeInvite = async (invite: StoreInvite) => {
    if (!currentUser) return;
    const isLeavingSharedStore = invite.ownerId !== currentUser.uid && invite.status === 'accepted';
    setInviteActionLoading(true);
    if (isLeavingSharedStore) {
      setPreferPersonalStore(true);
    }
    try {
      await revokeOrLeaveStoreAccess(invite.id, invite.ownerId, invite.memberUid);
      showToast(
        'success',
        invite.ownerId === currentUser.uid
          ? 'সহযোগীর অ্যাক্সেস বাতিল করা হয়েছে।'
          : 'যৌথ স্টোর অ্যাক্সেস বাতিল করা হয়েছে।'
      );
    } catch (err) {
      if (isLeavingSharedStore) {
        setPreferPersonalStore(false);
      }
      showToast('error', err instanceof Error ? err.message : 'অ্যাক্সেস পরিবর্তন করা যায়নি।');
    } finally {
      setInviteActionLoading(false);
    }
  };

  const handleInviteMember = async (email: string) => {
    if (!currentUser) return;
    await createStoreInvite(currentUser, email);
    showToast('success', 'সহযোগীর জিমেইলে আমন্ত্রণ পাঠানো হয়েছে।');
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
        hasSyncUrl={Boolean(webAppUrl) && isStoreOwner}
        lowStockCount={lowStockItems.length}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {pendingInvite && (
          <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Users className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-800 space-y-0.5">
                <p className="font-bold text-slate-900">
                  যৌথ স্টোর আমন্ত্রণ:{' '}
                  <span>{pendingInvite.ownerName || pendingInvite.ownerEmail}</span>
                </p>
                <p className="text-slate-600">
                  <span className="font-tech">{pendingInvite.ownerEmail}</span> আপনাকে তাঁর স্টোর রুম একসাথে পরিচালনার আমন্ত্রণ জানিয়েছেন।
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={inviteActionLoading}
                onClick={() => void handleAcceptInvite(pendingInvite)}
                className="min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold rounded-lg cursor-pointer"
              >
                যোগ দিন
              </button>
              <button
                type="button"
                disabled={inviteActionLoading}
                onClick={() => void handleDeclineOrRevokeInvite(pendingInvite)}
                className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 text-xs sm:text-sm font-medium rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
            </div>
          </div>
        )}

        {!isStoreOwner && acceptedSharedInvite && (
          <div className="px-3.5 py-2.5 bg-slate-900 text-white rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate">
                যৌথ স্টোর:{' '}
                <strong className="text-amber-300">
                  {acceptedSharedInvite.ownerName || acceptedSharedInvite.ownerEmail}
                </strong>{' '}
                (২ জনে পরিচালিত)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreferPersonalStore(true)}
              className="self-start sm:self-auto px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-medium rounded-lg shrink-0 cursor-pointer"
            >
              নিজের স্টোরে ফিরুন
            </button>
          </div>
        )}

        {isStoreOwner && acceptedSharedInvite && (
          <div className="px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs text-slate-700">
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="truncate">
                আপনি এখন নিজের স্টোরে আছেন। যৌথ স্টোর ({acceptedSharedInvite.ownerName || acceptedSharedInvite.ownerEmail}) যুক্ত আছে।
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreferPersonalStore(false)}
              className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 font-semibold rounded-md shrink-0 cursor-pointer"
            >
              যৌথ স্টোরে যান
            </button>
          </div>
        )}

        <SummaryCards
          totalItems={summaryStats.totalItems}
          lowStockCount={summaryStats.lowStockCount}
          todayInCount={summaryStats.todayInCount}
          todayInEntries={summaryStats.todayInEntries}
          todayOutCount={summaryStats.todayOutCount}
          todayOutEntries={summaryStats.todayOutEntries}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          hasSyncUrl={Boolean(webAppUrl) && isStoreOwner}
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
            allItems={items}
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
              if (!isStoreOwner) return;
              setEditingItem(item);
              setPendingBarcode('');
              setIsAddItemOpen(true);
            }}
            onDeleteItem={(item) => setDeletingItem(item)}
            canEdit={isStoreOwner}
            canDelete={isStoreOwner}
            canAddItem={true}
            onSelectItem={(item) => setSelectedProduct(item)}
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
            onViewLog={(log) => setSelectedLog(log)}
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
        editingItem={isStoreOwner ? editingItem : null}
        defaultBarcode={pendingBarcode}
        defaultCategory={
          categoryFilter !== 'ALL' && categoryFilter !== UNCATEGORIZED_FILTER ? categoryFilter : ''
        }
        onClose={() => {
          setIsAddItemOpen(false);
          setEditingItem(null);
          setPendingBarcode('');
        }}
        onSave={(data) => handleSaveItem(data)}
      />

      <TransactionModal
        isOpen={transactionModal.isOpen}
        mode={transactionModal.mode}
        items={items}
        preselectedItem={transactionModal.item}
        onClose={() => setTransactionModal((prev) => ({ ...prev, isOpen: false }))}
        onSubmit={(payload) => handleTransactionSubmit(payload)}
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
        isStoreOwner={isStoreOwner}
        activeSharedInvite={acceptedSharedInvite}
        ownedInvite={ownedInvite}
        storeMember={activeStoreMember}
        hasAvailableSharedStore={Boolean(acceptedSharedInvite)}
        isUsingPersonalStore={preferPersonalStore}
        teamRulesUnavailable={teamRulesUnavailable}
        onInviteMember={handleInviteMember}
        onRevokeOrLeave={handleDeclineOrRevokeInvite}
        onToggleStoreMode={(usePersonal) => setPreferPersonalStore(usePersonal)}
      />

      <ConfirmDeleteModal
        item={deletingItem}
        onCancel={() => setDeletingItem(null)}
        onConfirm={(target) => void handleConfirmDelete(target)}
      />

      <ProductDetailModal
        item={selectedProduct ? items.find((i) => i.id === selectedProduct.id) ?? selectedProduct : null}
        logs={logs}
        onClose={() => setSelectedProduct(null)}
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
        onInspectLog={(log) => {
          setSelectedProduct(null);
          setSelectedLog(log);
        }}
      />

      <TransactionDetailModal
        log={selectedLog ? logs.find((l) => l.id === selectedLog.id) ?? selectedLog : null}
        currentItem={
          selectedLog ? items.find((i) => i.id === selectedLog.itemId) ?? null : null
        }
        canManage={isStoreOwner}
        onClose={() => setSelectedLog(null)}
        onUpdateLog={handleUpdateLog}
        onDeleteLog={handleDeleteLogFromDetail}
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
