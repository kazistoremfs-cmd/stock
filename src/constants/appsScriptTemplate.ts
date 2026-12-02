export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * WeldStore Pro — Google Sheets Sync Backend (Code.gs)
 * Deploy as Web App:
 * 1. Execute as: Me (your Google account)
 * 2. Who has access: Anyone
 */

const SHEET_ITEMS = 'Items';
const SHEET_LOGS = 'Logs';

const ITEM_HEADERS = [
  'ID',
  'Name',
  'Spec',
  'Category',
  'Unit',
  'CurrentStock',
  'MinStock',
  'UpdatedAt'
];

const LOG_HEADERS = [
  'ID',
  'Timestamp',
  'Type',
  'ItemID',
  'ItemName',
  'ItemSpec',
  'Unit',
  'Quantity',
  'BalanceAfter',
  'Supplier',
  'ChallanNo',
  'TraineeName',
  'Batch',
  'Booth',
  'Note'
];

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function readItems(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, ITEM_HEADERS.length).getValues();
  return values
    .filter(function(r) { return r[0] !== ''; })
    .map(function(r) {
      return {
        id: String(r[0]),
        name: String(r[1]),
        spec: String(r[2] || ''),
        category: String(r[3]),
        unit: String(r[4]),
        currentStock: Number(r[5]) || 0,
        minStock: Number(r[6]) || 0,
        updatedAt: r[7] ? new Date(r[7]).toISOString() : new Date().toISOString()
      };
    });
}

function readLogs(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, LOG_HEADERS.length).getValues();
  return values
    .filter(function(r) { return r[0] !== ''; })
    .map(function(r) {
      return {
        id: String(r[0]),
        timestamp: r[1] ? new Date(r[1]).toISOString() : new Date().toISOString(),
        type: String(r[2]),
        itemId: String(r[3]),
        itemName: String(r[4]),
        itemSpec: String(r[5] || ''),
        unit: String(r[6]),
        quantity: Number(r[7]) || 0,
        balanceAfter: Number(r[8]) || 0,
        supplier: String(r[9] || ''),
        challanNo: String(r[10] || ''),
        traineeName: String(r[11] || ''),
        batch: String(r[12] || ''),
        booth: String(r[13] || ''),
        note: String(r[14] || '')
      };
    });
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getAll';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const itemsSheet = ensureSheet(ss, SHEET_ITEMS, ITEM_HEADERS);
    const logsSheet = ensureSheet(ss, SHEET_LOGS, LOG_HEADERS);

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        message: 'WeldStore Pro Sheet Connected',
        sheetName: ss.getName(),
        itemCount: Math.max(0, itemsSheet.getLastRow() - 1),
        logCount: Math.max(0, logsSheet.getLastRow() - 1),
        serverTime: new Date().toISOString()
      });
    }

    const items = readItems(itemsSheet);
    const logs = readLogs(logsSheet);

    return jsonResponse({
      ok: true,
      items: items,
      logs: logs,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Empty POST body' });
    }

    const body = JSON.parse(e.postData.contents);
    const action = body.action || 'syncAll';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const itemsSheet = ensureSheet(ss, SHEET_ITEMS, ITEM_HEADERS);
    const logsSheet = ensureSheet(ss, SHEET_LOGS, LOG_HEADERS);

    if (action === 'syncAll') {
      const items = Array.isArray(body.items) ? body.items : [];
      const logs = Array.isArray(body.logs) ? body.logs : [];

      // Replace Items tab cleanly
      if (itemsSheet.getLastRow() > 1) {
        itemsSheet.getRange(2, 1, itemsSheet.getLastRow() - 1, ITEM_HEADERS.length).clearContent();
      }
      if (items.length > 0) {
        const itemRows = items.map(function(item) {
          return [
            item.id || '',
            item.name || '',
            item.spec || '',
            item.category || '',
            item.unit || '',
            Number(item.currentStock) || 0,
            Number(item.minStock) || 0,
            item.updatedAt || new Date().toISOString()
          ];
        });
        itemsSheet.getRange(2, 1, itemRows.length, ITEM_HEADERS.length).setValues(itemRows);
      }

      // Replace Logs tab cleanly
      if (logsSheet.getLastRow() > 1) {
        logsSheet.getRange(2, 1, logsSheet.getLastRow() - 1, LOG_HEADERS.length).clearContent();
      }
      if (logs.length > 0) {
        const logRows = logs.map(function(log) {
          return [
            log.id || '',
            log.timestamp || new Date().toISOString(),
            log.type || '',
            log.itemId || '',
            log.itemName || '',
            log.itemSpec || '',
            log.unit || '',
            Number(log.quantity) || 0,
            Number(log.balanceAfter) || 0,
            log.supplier || '',
            log.challanNo || '',
            log.traineeName || '',
            log.batch || '',
            log.booth || '',
            log.note || ''
          ];
        });
        logsSheet.getRange(2, 1, logRows.length, LOG_HEADERS.length).setValues(logRows);
      }

      return jsonResponse({
        ok: true,
        syncedItems: items.length,
        syncedLogs: logs.length,
        serverTime: new Date().toISOString()
      });
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}
`;
