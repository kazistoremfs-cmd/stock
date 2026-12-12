import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AL_ZAHID_PDF_ITEMS,
  AL_ZAHID_SEED_STORAGE_PREFIX,
  AL_ZAHID_TARGET_UID,
} from '../data/alZahidStoreSeed';
import { LEGACY_SAMPLE_ITEM_IDS, LEGACY_SAMPLE_LOG_IDS } from '../data/initialData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  InventoryItem,
  StoreInvite,
  StoreMember,
  TransactionLog,
  TransactionType,
} from '../types/inventory';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_STOCK_LIMIT = 10_000_000;

function clampStr(value: string | undefined | null, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function clampNum(value: unknown, min: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(MAX_STOCK_LIMIT, Math.max(min, Number(num.toFixed(3))));
}

function sanitizeDocId(rawId: string | undefined, fallbackPrefix: string): string {
  const cleaned = (rawId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toIsoString(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' && ts) {
    return ts;
  }
  return new Date().toISOString();
}

function buildLogWriteData(
  userId: string,
  log: Omit<TransactionLog, 'id' | 'timestamp'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: userId,
    type: log.type === TransactionType.OUT ? TransactionType.OUT : TransactionType.IN,
    itemId: sanitizeDocId(log.itemId, 'item'),
    itemName: clampStr(log.itemName, 120) || 'আইটেম',
    itemSpec: clampStr(log.itemSpec, 120),
    unit: clampStr(log.unit, 40) || 'পিস',
    quantity: clampNum(log.quantity, 0.001, 1),
    balanceAfter: clampNum(log.balanceAfter, 0, 0),
    createdAt: serverTimestamp(),
  };

  const supplier = clampStr(log.supplier, 120);
  const challanNo = clampStr(log.challanNo, 80);
  const traineeName = clampStr(log.traineeName, 120);
  const batch = clampStr(log.batch, 80);
  const booth = clampStr(log.booth, 80);
  const note = clampStr(log.note, 250);
  const performedBy = clampStr(log.performedBy, 120);

  if (supplier) payload.supplier = supplier;
  if (challanNo) payload.challanNo = challanNo;
  if (traineeName) payload.traineeName = traineeName;
  if (batch) payload.batch = batch;
  if (booth) payload.booth = booth;
  if (note) payload.note = note;
  if (performedBy) payload.performedBy = performedBy;

  return payload;
}

export async function ensureUserProfile(user: User): Promise<{ isNewAccount: boolean }> {
  const hasGoogleProvider = user.providerData?.some((p) => p.providerId === 'google.com');
  if (!user.uid || !user.email || !user.emailVerified || !hasGoogleProvider) {
    throw new Error('শুধুমাত্র যাচাইকৃত জিমেইল (Google) অ্যাকাউন্ট অনুমোদিত।');
  }

  const profilePath = `users/${user.uid}/private/profile`;
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

  try {
    const snap = await getDoc(profileRef);
    const displayName = clampStr(user.displayName || user.email.split('@')[0], 120) || 'স্টোর ব্যবহারকারী';
    const photoURL = clampStr(user.photoURL, 500);

    if (!snap.exists()) {
      const createData: Record<string, unknown> = {
        ownerId: user.uid,
        email: clampStr(user.email, 254),
        displayName,
        role: 'owner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        createData.photoURL = photoURL;
      }
      try {
        await setDoc(profileRef, createData);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, profilePath);
      }
      return { isNewAccount: true };
    }

    const updateData: Record<string, unknown> = {
      displayName,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      updateData.photoURL = photoURL;
    }
    try {
      await updateDoc(profileRef, updateData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, profilePath);
    }
    return { isNewAccount: false };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, profilePath);
  }
}

export async function purgeLegacySampleRecords(userId: string): Promise<void> {
  const basePath = `users/${userId}`;
  try {
    const [itemsSnap, logsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', userId, 'items'), where('ownerId', '==', userId))),
      getDocs(query(collection(db, 'users', userId, 'logs'), where('ownerId', '==', userId))),
    ]);

    const logRefsToDelete = logsSnap.docs
      .filter((d) => {
        const data = d.data();
        const itemId = typeof data.itemId === 'string' ? data.itemId : '';
        return LEGACY_SAMPLE_LOG_IDS.has(d.id) || LEGACY_SAMPLE_ITEM_IDS.has(itemId);
      })
      .map((d) => d.ref);

    const itemRefsToDelete = itemsSnap.docs
      .filter((d) => LEGACY_SAMPLE_ITEM_IDS.has(d.id))
      .map((d) => d.ref);

    if (logRefsToDelete.length === 0 && itemRefsToDelete.length === 0) {
      return;
    }

    let batch = writeBatch(db);
    let opCount = 0;

    const commitAndReset = async () => {
      if (opCount > 0) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (const ref of logRefsToDelete) {
      batch.delete(ref);
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    for (const ref of itemRefsToDelete) {
      batch.delete(ref);
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    await commitAndReset();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, basePath);
  }
}

export function subscribeToStoreData(
  userId: string,
  onItems: (items: InventoryItem[]) => void,
  onLogs: (logs: TransactionLog[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const itemsPath = `users/${userId}/items`;
  const logsPath = `users/${userId}/logs`;

  const itemsQuery = query(
    collection(db, 'users', userId, 'items'),
    where('ownerId', '==', userId)
  );

  const logsQuery = query(
    collection(db, 'users', userId, 'logs'),
    where('ownerId', '==', userId)
  );

  const unsubItems = onSnapshot(
    itemsQuery,
    (snapshot) => {
      const parsed: InventoryItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: typeof data.name === 'string' ? data.name : '',
          spec: typeof data.spec === 'string' ? data.spec : '',
          category: typeof data.category === 'string' && data.category ? data.category : undefined,
          barcode: typeof data.barcode === 'string' && data.barcode ? data.barcode : undefined,
          unit: typeof data.unit === 'string' ? data.unit : 'পিস',
          currentStock: typeof data.currentStock === 'number' ? data.currentStock : 0,
          minStock: typeof data.minStock === 'number' ? data.minStock : 0,
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      parsed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onItems(parsed);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, itemsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubLogs = onSnapshot(
    logsQuery,
    (snapshot) => {
      const parsed: TransactionLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          timestamp: toIsoString(data.createdAt),
          type: data.type === TransactionType.OUT ? TransactionType.OUT : TransactionType.IN,
          itemId: typeof data.itemId === 'string' ? data.itemId : '',
          itemName: typeof data.itemName === 'string' ? data.itemName : '',
          itemSpec: typeof data.itemSpec === 'string' ? data.itemSpec : '',
          unit: typeof data.unit === 'string' ? data.unit : '',
          quantity: typeof data.quantity === 'number' ? data.quantity : 0,
          balanceAfter: typeof data.balanceAfter === 'number' ? data.balanceAfter : 0,
          supplier: typeof data.supplier === 'string' ? data.supplier : undefined,
          challanNo: typeof data.challanNo === 'string' ? data.challanNo : undefined,
          traineeName: typeof data.traineeName === 'string' ? data.traineeName : undefined,
          batch: typeof data.batch === 'string' ? data.batch : undefined,
          booth: typeof data.booth === 'string' ? data.booth : undefined,
          note: typeof data.note === 'string' ? data.note : undefined,
          performedBy: typeof data.performedBy === 'string' ? data.performedBy : undefined,
        };
      });
      parsed.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onLogs(parsed);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, logsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubItems();
    unsubLogs();
  };
}

export async function saveInventoryItem(
  userId: string,
  data: {
    id?: string;
    name: string;
    spec: string;
    category?: string;
    barcode?: string;
    unit: string;
    initialStock: number;
    minStock: number;
    performedBy?: string;
  }
): Promise<void> {
  const cleanName = clampStr(data.name, 120);
  const cleanSpec = clampStr(data.spec, 120);
  const cleanCategory = clampStr(data.category, 40);
  const cleanBarcode = clampStr(data.barcode, 80);
  const cleanUnit = clampStr(data.unit, 40) || 'পিস';
  const cleanMinStock = clampNum(data.minStock, 0, 0);
  const cleanInitialStock = clampNum(data.initialStock, 0, 0);

  if (!cleanName) {
    throw new Error('আইটেমের নাম আবশ্যক।');
  }

  if (data.id) {
    const itemId = sanitizeDocId(data.id, 'item');
    const itemPath = `users/${userId}/items/${itemId}`;
    try {
      await updateDoc(doc(db, 'users', userId, 'items', itemId), {
        name: cleanName,
        spec: cleanSpec,
        category: cleanCategory,
        barcode: cleanBarcode,
        unit: cleanUnit,
        minStock: cleanMinStock,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, itemPath);
    }
    return;
  }

  const itemId = sanitizeDocId(`item-${Date.now()}`, 'item');
  const itemPath = `users/${userId}/items/${itemId}`;
  const batch = writeBatch(db);

  const createPayload: Record<string, unknown> = {
    ownerId: userId,
    name: cleanName,
    spec: cleanSpec,
    unit: cleanUnit,
    currentStock: cleanInitialStock,
    minStock: cleanMinStock,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanCategory) {
    createPayload.category = cleanCategory;
  }
  if (cleanBarcode) {
    createPayload.barcode = cleanBarcode;
  }

  batch.set(doc(db, 'users', userId, 'items', itemId), createPayload);

  if (cleanInitialStock > 0) {
    const logId = sanitizeDocId(`log-${Date.now()}`, 'log');
    batch.set(
      doc(db, 'users', userId, 'logs', logId),
      buildLogWriteData(userId, {
        type: TransactionType.IN,
        itemId,
        itemName: cleanName,
        itemSpec: cleanSpec,
        unit: cleanUnit,
        quantity: cleanInitialStock,
        balanceAfter: cleanInitialStock,
        supplier: 'প্রাথমিক মজুদ',
        note: 'নতুন আইটেম যোগ',
        performedBy: data.performedBy,
      })
    );
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, itemPath);
  }
}

export async function deleteInventoryItem(userId: string, itemId: string): Promise<void> {
  const safeId = sanitizeDocId(itemId, 'item');
  const itemPath = `users/${userId}/items/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'items', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, itemPath);
  }
}

export async function revertTransactionLog(
  userId: string,
  log: TransactionLog
): Promise<{ itemName: string; unit: string; delta: number; itemUpdated: boolean }> {
  const safeLogId = sanitizeDocId(log.id, 'log');
  const logRef = doc(db, 'users', userId, 'logs', safeLogId);
  const logPath = `users/${userId}/logs/${safeLogId}`;

  try {
    return await runTransaction(db, async (tx) => {
      const logSnap = await tx.get(logRef);
      if (!logSnap.exists()) {
        throw new Error('এই লেনদেনটি ইতিমধ্যে মুছে ফেলা হয়েছে।');
      }

      const logData = logSnap.data();
      const logType = logData.type === TransactionType.OUT ? TransactionType.OUT : TransactionType.IN;
      const rawItemId = typeof logData.itemId === 'string' && logData.itemId ? logData.itemId : log.itemId;
      const safeItemId = sanitizeDocId(rawItemId, 'item');
      const itemRef = doc(db, 'users', userId, 'items', safeItemId);
      const itemSnap = await tx.get(itemRef);

      const qty = clampNum(logData.quantity ?? log.quantity, 0.001, 0);
      const itemName = typeof logData.itemName === 'string' && logData.itemName ? logData.itemName : log.itemName;
      const unit = typeof logData.unit === 'string' && logData.unit ? logData.unit : log.unit;
      const delta = logType === TransactionType.OUT ? qty : -qty;

      let itemUpdated = false;
      if (itemSnap.exists() && qty > 0) {
        const currentStock =
          typeof itemSnap.data().currentStock === 'number' ? itemSnap.data().currentStock : 0;
        const nextStock =
          logType === TransactionType.OUT
            ? Math.min(MAX_STOCK_LIMIT, Number((currentStock + qty).toFixed(3)))
            : Math.max(0, Number((currentStock - qty).toFixed(3)));

        tx.update(itemRef, {
          currentStock: nextStock,
          updatedAt: serverTimestamp(),
        });
        itemUpdated = true;
      }

      tx.delete(logRef);
      return { itemName, unit, delta, itemUpdated };
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('ইতিমধ্যে মুছে ফেলা হয়েছে')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, logPath);
  }
}

export async function updateTransactionLog(
  userId: string,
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
): Promise<{
  itemName: string;
  unit: string;
  quantity: number;
  stockDelta: number;
  itemUpdated: boolean;
}> {
  const safeLogId = sanitizeDocId(log.id, 'log');
  const logRef = doc(db, 'users', userId, 'logs', safeLogId);
  const logPath = `users/${userId}/logs/${safeLogId}`;

  const nextQty = Number(Number(updates.quantity).toFixed(3));
  if (!Number.isFinite(nextQty) || nextQty <= 0 || nextQty > MAX_STOCK_LIMIT) {
    throw new Error('পরিমাণ অবশ্যই শূন্যের বেশি এবং অনুমোদিত সীমার মধ্যে হতে হবে।');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const logSnap = await tx.get(logRef);
      if (!logSnap.exists()) {
        throw new Error('এই লেনদেনটি আর পাওয়া যায়নি।');
      }

      const logData = logSnap.data();
      const logType = logData.type === TransactionType.OUT ? TransactionType.OUT : TransactionType.IN;
      const rawItemId =
        typeof logData.itemId === 'string' && logData.itemId ? logData.itemId : log.itemId;
      const safeItemId = sanitizeDocId(rawItemId, 'item');
      const itemRef = doc(db, 'users', userId, 'items', safeItemId);
      const itemSnap = await tx.get(itemRef);

      const oldQty = clampNum(logData.quantity ?? log.quantity, 0.001, 0);
      const itemName =
        typeof logData.itemName === 'string' && logData.itemName ? logData.itemName : log.itemName;
      const unit = typeof logData.unit === 'string' && logData.unit ? logData.unit : log.unit;
      const oldBalanceAfter = clampNum(logData.balanceAfter ?? log.balanceAfter, 0, 0);

      // OUT: reducing issued quantity returns stock (+), increasing reduces stock (-)
      // IN: increasing deposited quantity adds stock (+), reducing subtracts stock (-)
      const stockDelta =
        logType === TransactionType.OUT
          ? Number((oldQty - nextQty).toFixed(3))
          : Number((nextQty - oldQty).toFixed(3));

      let itemUpdated = false;
      let nextBalanceAfter = Math.max(0, Number((oldBalanceAfter + stockDelta).toFixed(3)));

      if (itemSnap.exists() && stockDelta !== 0) {
        const currentStock =
          typeof itemSnap.data().currentStock === 'number' ? itemSnap.data().currentStock : 0;
        const nextStock = Number((currentStock + stockDelta).toFixed(3));
        if (nextStock < 0) {
          throw new Error(
            `অপর্যাপ্ত স্টক! বর্তমান মজুদ ${currentStock} ${unit} থাকায় এতটা পরিবর্তন করা যাবে না।`
          );
        }
        if (nextStock > MAX_STOCK_LIMIT) {
          throw new Error('স্টকের পরিমাণ অনুমোদিত সীমা অতিক্রম করেছে।');
        }
        tx.update(itemRef, {
          currentStock: nextStock,
          updatedAt: serverTimestamp(),
        });
        nextBalanceAfter = Math.min(MAX_STOCK_LIMIT, nextBalanceAfter);
        itemUpdated = true;
      }

      const logUpdatePayload: Record<string, unknown> = {
        quantity: nextQty,
        balanceAfter: Math.min(MAX_STOCK_LIMIT, nextBalanceAfter),
        note: clampStr(updates.note, 250),
      };

      if (logType === TransactionType.IN) {
        logUpdatePayload.supplier = clampStr(updates.supplier, 120);
        logUpdatePayload.challanNo = clampStr(updates.challanNo, 80);
      } else {
        logUpdatePayload.traineeName = clampStr(updates.traineeName, 120);
        logUpdatePayload.batch = clampStr(updates.batch, 80);
        logUpdatePayload.booth = clampStr(updates.booth, 80);
      }

      tx.update(logRef, logUpdatePayload);

      return { itemName, unit, quantity: nextQty, stockDelta, itemUpdated };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('পাওয়া যায়নি') ||
        err.message.includes('অপর্যাপ্ত স্টক') ||
        err.message.includes('অনুমোদিত সীমা') ||
        err.message.includes('শূন্যের বেশি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, logPath);
  }
}

export async function recordStockTransaction(
  userId: string,
  payload: {
    type: TransactionType;
    itemId: string;
    quantity: number;
    supplier?: string;
    challanNo?: string;
    traineeName?: string;
    batch?: string;
    booth?: string;
    note?: string;
    performedBy?: string;
  }
): Promise<{ itemName: string; unit: string; quantity: number; isOut: boolean }> {
  const safeItemId = sanitizeDocId(payload.itemId, 'item');
  const qty = Number(Number(payload.quantity).toFixed(3));
  if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_STOCK_LIMIT) {
    throw new Error('পরিমাণ অবশ্যই শূন্যের বেশি এবং অনুমোদিত সীমার মধ্যে হতে হবে।');
  }

  const isOut = payload.type === TransactionType.OUT;
  const itemRef = doc(db, 'users', userId, 'items', safeItemId);
  const logId = sanitizeDocId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'log');
  const logRef = doc(db, 'users', userId, 'logs', logId);
  const itemPath = `users/${userId}/items/${safeItemId}`;

  try {
    return await runTransaction(db, async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists()) {
        throw new Error('নির্বাচিত আইটেমটি পাওয়া যায়নি।');
      }

      const data = itemSnap.data();
      const currentStock = typeof data.currentStock === 'number' ? data.currentStock : 0;
      const itemName = typeof data.name === 'string' ? data.name : 'আইটেম';
      const itemSpec = typeof data.spec === 'string' ? data.spec : '';
      const unit = typeof data.unit === 'string' ? data.unit : 'পিস';

      if (isOut && qty > currentStock) {
        throw new Error('অপর্যাপ্ত স্টক! ইস্যু বাতিল করা হয়েছে।');
      }

      const nextStock = isOut
        ? Math.max(0, Number((currentStock - qty).toFixed(3)))
        : Number((currentStock + qty).toFixed(3));

      tx.update(itemRef, {
        currentStock: nextStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        logRef,
        buildLogWriteData(userId, {
          type: payload.type,
          itemId: safeItemId,
          itemName,
          itemSpec,
          unit,
          quantity: qty,
          balanceAfter: nextStock,
          supplier: payload.supplier,
          challanNo: payload.challanNo,
          traineeName: payload.traineeName,
          batch: payload.batch,
          booth: payload.booth,
          note: payload.note,
          performedBy: payload.performedBy,
        })
      );

      return { itemName, unit, quantity: qty, isOut };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('অপর্যাপ্ত স্টক') ||
        err.message.includes('পাওয়া যায়নি') ||
        err.message.includes('শূন্যের বেশি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, itemPath);
  }
}

export async function replaceAllStoreData(
  userId: string,
  existingItems: InventoryItem[],
  existingLogs: TransactionLog[],
  nextItems: InventoryItem[],
  nextLogs: TransactionLog[]
): Promise<void> {
  const basePath = `users/${userId}`;

  // Build valid item ID map so logs reference valid items (enforced by existsAfter rule)
  const idMap = new Map<string, string>();
  const sanitizedItems = nextItems.map((item, idx) => {
    const safeId = sanitizeDocId(item.id, `item-${idx}`);
    idMap.set(item.id, safeId);
    const cleanCategory = clampStr(item.category, 40);
    const cleanBarcode = clampStr(item.barcode, 80);
    return {
      safeId,
      data: {
        ownerId: userId,
        name: clampStr(item.name, 120) || 'আইটেম',
        spec: clampStr(item.spec, 120),
        ...(cleanCategory ? { category: cleanCategory } : {}),
        ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
        unit: clampStr(item.unit, 40) || 'পিস',
        currentStock: clampNum(item.currentStock, 0, 0),
        minStock: clampNum(item.minStock, 0, 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    };
  });

  const validItemIds = new Set(sanitizedItems.map((i) => i.safeId));

  const sanitizedLogs = nextLogs
    .map((log, idx) => {
      const mappedItemId = idMap.get(log.itemId) ?? sanitizeDocId(log.itemId, 'item');
      if (!validItemIds.has(mappedItemId)) return null;
      const safeId = sanitizeDocId(log.id, `log-${idx}`);
      return {
        safeId,
        data: buildLogWriteData(userId, {
          ...log,
          itemId: mappedItemId,
          quantity: Math.max(0.001, Number(log.quantity) || 1),
          balanceAfter: Math.max(0, Number(log.balanceAfter) || 0),
        }),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  try {
    // 1. Delete existing logs first, then existing items (so no orphan rules issues)
    let batch = writeBatch(db);
    let opCount = 0;

    const commitAndReset = async () => {
      if (opCount > 0) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (const log of existingLogs) {
      batch.delete(doc(db, 'users', userId, 'logs', sanitizeDocId(log.id, 'log')));
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    for (const item of existingItems) {
      batch.delete(doc(db, 'users', userId, 'items', sanitizeDocId(item.id, 'item')));
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    await commitAndReset();

    // 2. Write items FIRST, then logs in the same/subsequent batch
    for (const item of sanitizedItems) {
      batch.set(doc(db, 'users', userId, 'items', item.safeId), item.data);
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    for (const log of sanitizedLogs) {
      batch.set(doc(db, 'users', userId, 'logs', log.safeId), log.data);
      opCount += 1;
      if (opCount >= 400) await commitAndReset();
    }
    await commitAndReset();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, basePath);
  }
}

function parseInviteDoc(id: string, data: Record<string, unknown>): StoreInvite {
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : '',
    memberEmail: typeof data.memberEmail === 'string' ? data.memberEmail : '',
    status: data.status === 'accepted' ? 'accepted' : 'pending',
    memberUid: typeof data.memberUid === 'string' ? data.memberUid : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeToTeamAccess(
  userId: string,
  userEmail: string,
  onOwnedInvites: (invites: StoreInvite[]) => void,
  onReceivedInvites: (invites: StoreInvite[]) => void,
  onMembers: (members: StoreMember[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const cleanEmail = userEmail.trim().toLowerCase();

  const ownedInvitesQuery = query(
    collection(db, 'invites'),
    where('ownerId', '==', userId)
  );
  const receivedInvitesQuery = query(
    collection(db, 'invites'),
    where('memberEmail', '==', cleanEmail)
  );
  const membersQuery = query(
    collection(db, 'users', userId, 'members'),
    where('ownerId', '==', userId)
  );

  const unsubOwned = onSnapshot(
    ownedInvitesQuery,
    (snapshot) => {
      const list = snapshot.docs.map((d) => parseInviteDoc(d.id, d.data()));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onOwnedInvites(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'invites');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubReceived = onSnapshot(
    receivedInvitesQuery,
    (snapshot) => {
      const list = snapshot.docs.map((d) => parseInviteDoc(d.id, d.data()));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onReceivedInvites(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'invites');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubMembers = onSnapshot(
    membersQuery,
    (snapshot) => {
      const list: StoreMember[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : userId,
          memberUid: typeof data.memberUid === 'string' ? data.memberUid : d.id,
          memberEmail: typeof data.memberEmail === 'string' ? data.memberEmail : '',
          displayName: typeof data.displayName === 'string' ? data.displayName : '',
          inviteId: typeof data.inviteId === 'string' ? data.inviteId : '',
          role: 'manager',
          createdAt: toIsoString(data.createdAt),
        };
      });
      onMembers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `users/${userId}/members`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubOwned();
    unsubReceived();
    unsubMembers();
  };
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createStoreInvite(user: User, rawMemberEmail: string): Promise<void> {
  const ownerEmail = (user.email ?? '').trim();
  const memberEmail = rawMemberEmail.trim().toLowerCase();

  if (!ownerEmail) {
    throw new Error('আপনার জিমেইল তথ্য পাওয়া যায়নি।');
  }
  if (!SIMPLE_EMAIL_REGEX.test(memberEmail) || memberEmail.length > 254) {
    throw new Error('অনুগ্রহ করে একটি সঠিক জিমেইল ঠিকানা লিখুন।');
  }
  if (memberEmail === ownerEmail.toLowerCase()) {
    throw new Error('নিজের জিমেইল ঠিকানায় আমন্ত্রণ পাঠানো যাবে না।');
  }

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'invites'), where('ownerId', '==', user.uid))
    );
    if (existingSnap.size >= 1) {
      throw new Error('এই স্টোরে ইতিমধ্যে ১ জন সহযোগী যুক্ত বা অপেক্ষমাণ রয়েছে (সর্বোচ্চ ২ জন)।');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('সহযোগী')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.LIST, 'invites');
  }

  const inviteId = sanitizeDocId(`inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'inv');
  const invitePath = `invites/${inviteId}`;
  const ownerName = clampStr(user.displayName || ownerEmail.split('@')[0], 120) || 'স্টোর মালিক';

  try {
    await setDoc(doc(db, 'invites', inviteId), {
      ownerId: user.uid,
      ownerEmail: clampStr(ownerEmail, 254),
      ownerName,
      memberEmail,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, invitePath);
  }
}

export async function acceptStoreInvite(user: User, invite: StoreInvite): Promise<void> {
  const userEmail = (user.email ?? '').trim().toLowerCase();
  if (!user.uid || !userEmail || userEmail !== invite.memberEmail.toLowerCase()) {
    throw new Error('এই আমন্ত্রণটি আপনার বর্তমান জিমেইল অ্যাকাউন্টের জন্য নয়।');
  }
  if (invite.ownerId === user.uid) {
    throw new Error('নিজের স্টোরে সহযোগী হিসেবে যোগ দেওয়া যাবে না।');
  }

  const safeInviteId = sanitizeDocId(invite.id, 'inv');
  const inviteRef = doc(db, 'invites', safeInviteId);
  const memberRef = doc(db, 'users', invite.ownerId, 'members', user.uid);
  const displayName = clampStr(user.displayName || userEmail.split('@')[0], 120) || 'সহযোগী';

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'accepted',
    memberUid: user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(memberRef, {
    ownerId: invite.ownerId,
    memberUid: user.uid,
    memberEmail: userEmail,
    displayName,
    inviteId: safeInviteId,
    role: 'manager',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invites/${safeInviteId}`);
  }
}

export async function revokeOrLeaveStoreAccess(
  inviteId: string,
  ownerId: string,
  memberUid?: string
): Promise<void> {
  const safeInviteId = sanitizeDocId(inviteId, 'inv');
  const inviteRef = doc(db, 'invites', safeInviteId);

  try {
    const batch = writeBatch(db);
    if (memberUid) {
      const safeMemberUid = sanitizeDocId(memberUid, 'member');
      const memberRef = doc(db, 'users', ownerId, 'members', safeMemberUid);
      const memberSnap = await getDoc(memberRef).catch(() => null);
      if (memberSnap && memberSnap.exists()) {
        batch.delete(memberRef);
      }
    }
    batch.delete(inviteRef);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invites/${safeInviteId}`);
  }
}

const inFlightAlZahidSeeds = new Map<string, Promise<number>>();

export function markAlZahidSeedCompleted(storeOwnerId: string): void {
  if (storeOwnerId !== AL_ZAHID_TARGET_UID) return;
  try {
    localStorage.setItem(`${AL_ZAHID_SEED_STORAGE_PREFIX}${storeOwnerId}`, 'done');
  } catch {
    // Ignore storage errors
  }
}

export async function seedAlZahidStoreIfNeeded(
  storeOwnerId: string,
  performedBy?: string
): Promise<number> {
  if (storeOwnerId !== AL_ZAHID_TARGET_UID) {
    return 0;
  }

  try {
    if (localStorage.getItem(`${AL_ZAHID_SEED_STORAGE_PREFIX}${storeOwnerId}`) === 'done') {
      return 0;
    }
  } catch {
    // Ignore storage errors
  }

  const existingTask = inFlightAlZahidSeeds.get(storeOwnerId);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const basePath = `users/${storeOwnerId}`;
    try {
      const [itemsSnap, logsSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', storeOwnerId, 'items'), where('ownerId', '==', storeOwnerId))),
        getDocs(query(collection(db, 'users', storeOwnerId, 'logs'), where('ownerId', '==', storeOwnerId))),
      ]);

      const alreadySeededInFirestore =
        itemsSnap.docs.some((d) => d.id.startsWith('alzahid-pdf-item-')) ||
        logsSnap.docs.some((d) => d.id.startsWith('alzahid-pdf-log-'));

      if (alreadySeededInFirestore) {
        markAlZahidSeedCompleted(storeOwnerId);
        return 0;
      }

      const existingNameSpecSet = new Set<string>();
      for (const itemDoc of itemsSnap.docs) {
        const data = itemDoc.data();
        const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
        const spec = typeof data.spec === 'string' ? data.spec.trim().toLowerCase() : '';
        if (name) {
          existingNameSpecSet.add(`${name}|${spec}`);
        }
      }

      const itemsToCreate = AL_ZAHID_PDF_ITEMS.filter((seedItem) => {
        const key = `${seedItem.name.trim().toLowerCase()}|${seedItem.spec.trim().toLowerCase()}`;
        return !existingNameSpecSet.has(key);
      });

      if (itemsToCreate.length === 0) {
        markAlZahidSeedCompleted(storeOwnerId);
        return 0;
      }

      let batch = writeBatch(db);
      let opCount = 0;

      const commitAndReset = async () => {
        if (opCount > 0) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      };

      // Write all items first so log existsAfter rule succeeds cleanly
      for (const seedItem of itemsToCreate) {
        const itemId = sanitizeDocId(seedItem.id, 'alzahid-pdf-item');
        const cleanName = clampStr(seedItem.name, 120);
        const cleanSpec = clampStr(seedItem.spec, 120);
        const cleanCategory = clampStr(seedItem.category, 40);
        const cleanUnit = clampStr(seedItem.unit, 40) || 'পিস';
        const cleanStock = clampNum(seedItem.currentStock, 0, 0);
        const cleanMinStock = clampNum(seedItem.minStock, 0, 2);

        const itemPayload: Record<string, unknown> = {
          ownerId: storeOwnerId,
          name: cleanName,
          spec: cleanSpec,
          unit: cleanUnit,
          currentStock: cleanStock,
          minStock: cleanMinStock,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanCategory) {
          itemPayload.category = cleanCategory;
        }

        batch.set(doc(db, 'users', storeOwnerId, 'items', itemId), itemPayload);
        opCount += 1;
        if (opCount >= 350) await commitAndReset();
      }

      for (const seedItem of itemsToCreate) {
        const cleanStock = clampNum(seedItem.currentStock, 0, 0);
        if (cleanStock <= 0) continue;

        const itemId = sanitizeDocId(seedItem.id, 'alzahid-pdf-item');
        const logId = sanitizeDocId(
          seedItem.id.replace('alzahid-pdf-item-', 'alzahid-pdf-log-'),
          'alzahid-pdf-log'
        );

        batch.set(
          doc(db, 'users', storeOwnerId, 'logs', logId),
          buildLogWriteData(storeOwnerId, {
            type: TransactionType.IN,
            itemId,
            itemName: seedItem.name,
            itemSpec: seedItem.spec,
            unit: seedItem.unit,
            quantity: cleanStock,
            balanceAfter: cleanStock,
            supplier: 'PDF স্টক খাতা',
            note: 'হাতের লেখা স্টক খাতা থেকে যুক্ত',
            performedBy,
          })
        );
        opCount += 1;
        if (opCount >= 350) await commitAndReset();
      }

      await commitAndReset();
      markAlZahidSeedCompleted(storeOwnerId);
      return itemsToCreate.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, basePath);
    }
  })().finally(() => {
    inFlightAlZahidSeeds.delete(storeOwnerId);
  });

  inFlightAlZahidSeeds.set(storeOwnerId, task);
  return task;
}

const PLATE_TO_ELECTRODE_MIGRATION_PREFIX = 'alzahid_plate_to_electrode_v1_';
const inFlightPlateMigrations = new Map<string, Promise<number>>();

export async function migratePlateCategoryToElectrodeRodIfNeeded(
  storeOwnerId: string
): Promise<number> {
  if (!storeOwnerId) return 0;

  try {
    if (localStorage.getItem(`${PLATE_TO_ELECTRODE_MIGRATION_PREFIX}${storeOwnerId}`) === 'done') {
      return 0;
    }
  } catch {
    // Ignore storage errors
  }

  const existingTask = inFlightPlateMigrations.get(storeOwnerId);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const itemsPath = `users/${storeOwnerId}/items`;
    try {
      const itemsSnap = await getDocs(
        query(collection(db, 'users', storeOwnerId, 'items'), where('ownerId', '==', storeOwnerId))
      );

      const plateDocs = itemsSnap.docs.filter((d) => {
        const cat = d.data().category;
        return typeof cat === 'string' && cat.trim().toUpperCase() === 'PLATE';
      });

      if (plateDocs.length === 0) {
        try {
          localStorage.setItem(`${PLATE_TO_ELECTRODE_MIGRATION_PREFIX}${storeOwnerId}`, 'done');
        } catch {
          // Ignore storage errors
        }
        return 0;
      }

      let batch = writeBatch(db);
      let opCount = 0;

      const commitAndReset = async () => {
        if (opCount > 0) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      };

      for (const plateDoc of plateDocs) {
        batch.update(plateDoc.ref, {
          category: 'ইলেক্ট্রোড রড',
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
        if (opCount >= 350) await commitAndReset();
      }

      await commitAndReset();

      try {
        localStorage.setItem(`${PLATE_TO_ELECTRODE_MIGRATION_PREFIX}${storeOwnerId}`, 'done');
      } catch {
        // Ignore storage errors
      }
      return plateDocs.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, itemsPath);
    }
  })().finally(() => {
    inFlightPlateMigrations.delete(storeOwnerId);
  });

  inFlightPlateMigrations.set(storeOwnerId, task);
  return task;
}
