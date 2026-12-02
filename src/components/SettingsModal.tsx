import {
  Check,
  Cloud,
  Code2,
  Copy,
  Download,
  FileJson,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { GOOGLE_APPS_SCRIPT_CODE } from '../constants/appsScriptTemplate';
import { pingSheetsConnection, validateAppsScriptUrl } from '../services/sheetsSync';
import { SyncStatus } from '../types/inventory';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  webAppUrl: string;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  onSaveWebAppUrl: (url: string) => void;
  onPushToSheets: () => Promise<void>;
  onPullFromSheets: () => Promise<void>;
  onExportStockCsv: () => void;
  onExportLogsCsv: () => void;
  onBackupJson: () => void;
  onRestoreJson: (fileText: string) => Promise<void>;
  onClearAllData: () => Promise<void>;
  userEmail?: string | null;
  userName?: string | null;
  onSignOut?: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  webAppUrl,
  syncStatus,
  lastSyncedAt,
  onSaveWebAppUrl,
  onPushToSheets,
  onPullFromSheets,
  onExportStockCsv,
  onExportLogsCsv,
  onBackupJson,
  onRestoreJson,
  onClearAllData,
  userEmail,
  userName,
  onSignOut,
}: SettingsModalProps) {
  const [activeSubTab, setActiveSubTab] = useState<'sync' | 'script'>('sync');
  const [urlInput, setUrlInput] = useState(webAppUrl);
  const [testLoading, setTestLoading] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(webAppUrl);
      setStatusFeedback(null);
      setConfirmReset(false);
    }
  }, [isOpen, webAppUrl]);

  if (!isOpen) return null;

  const handleSaveUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onSaveWebAppUrl('');
      setStatusFeedback({
        type: 'info',
        message: 'Google Sheets URL মুছে ফেলা হয়েছে। এখন শুধু অফলাইন ক্যাশ সক্রিয়।',
      });
      return;
    }
    const validation = validateAppsScriptUrl(trimmed);
    if (!validation.valid) {
      setStatusFeedback({ type: 'error', message: validation.error || 'সঠিক URL নয়' });
      return;
    }
    onSaveWebAppUrl(validation.cleaned);
    setStatusFeedback({
      type: 'success',
      message: 'Web App URL সেভ হয়েছে। এখন "সংযোগ পরীক্ষা" বা "সিঙ্ক" চাপুন।',
    });
  };

  const handleTestConnection = async () => {
    const targetUrl = urlInput.trim();
    const validation = validateAppsScriptUrl(targetUrl);
    if (!validation.valid) {
      setStatusFeedback({ type: 'error', message: validation.error || 'সঠিক URL নয়' });
      return;
    }
    setTestLoading(true);
    setStatusFeedback(null);
    try {
      const res = await pingSheetsConnection(validation.cleaned);
      onSaveWebAppUrl(validation.cleaned);
      setStatusFeedback({
        type: 'success',
        message: `সংযোগ সফল! শীট: "${res.sheetName || 'Google Sheet'}" · আইটেম: ${
          res.itemCount ?? 0
        }, লগ: ${res.logCount ?? 0}`,
      });
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'সংযোগ পরীক্ষা ব্যর্থ হয়েছে।',
      });
    } finally {
      setTestLoading(false);
    }
  };

  const handlePush = async () => {
    setStatusFeedback(null);
    try {
      await onPushToSheets();
      setStatusFeedback({
        type: 'success',
        message: 'লোকাল স্টক ও লগ সফলভাবে Google Sheet-এ পাঠানো হয়েছে।',
      });
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'সিঙ্ক ব্যর্থ হয়েছে।',
      });
    }
  };

  const handlePull = async () => {
    setStatusFeedback(null);
    try {
      await onPullFromSheets();
      setStatusFeedback({
        type: 'success',
        message: 'Google Sheet থেকে সর্বশেষ ডেটা সফলভাবে লোড হয়েছে।',
      });
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ডেটা আনা ব্যর্থ হয়েছে।',
      });
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatusFeedback({
        type: 'error',
        message: 'ব্যাকআপ ফাইলটি ৫ মেগাবাইটের বেশি হতে পারবে না।',
      });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result === 'string') {
          await onRestoreJson(reader.result);
          setStatusFeedback({
            type: 'success',
            message: 'JSON ব্যাকআপ থেকে ডেটা সফলভাবে রিস্টোর হয়েছে।',
          });
        }
      } catch (err) {
        setStatusFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'JSON ফাইল পড়া যায়নি।',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setStatusFeedback({
        type: 'error',
        message: 'ক্লিপবোর্ডে কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি সিলেক্ট করে কপি করুন।',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="settings-modal-title" className="text-lg font-bold text-slate-900">
              Google Sheets সিঙ্ক ও ব্যাকআপ
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              লাইভ Google Sheet সংযোগ, এক্সেল CSV ডাউনলোড এবং JSON ব্যাকআপ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('sync')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeSubTab === 'sync'
                ? 'border-amber-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span>সিঙ্ক ও ব্যাকআপ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('script')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeSubTab === 'script'
                ? 'border-amber-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Code2 className="w-4 h-4" />
            <span>Apps Script কোড (Code.gs)</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-6">
          {statusFeedback && (
            <div
              className={`p-3.5 rounded-lg border text-xs sm:text-sm font-medium ${
                statusFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : statusFeedback.type === 'error'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {statusFeedback.message}
            </div>
          )}

          {activeSubTab === 'sync' ? (
            <>
              {/* Verified Account & Security Section */}
              {userEmail && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>যাচাইকৃত ও সুরক্ষিত জিমেইল অ্যাকাউন্ট</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {userName || userEmail}
                    </p>
                    <p className="text-xs text-slate-500 font-tech truncate">{userEmail}</p>
                  </div>
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSignOut();
                      }}
                      className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>লগআউট</span>
                    </button>
                  )}
                </div>
              )}

              {/* Google Apps Script Web App URL Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-bold text-slate-900">
                    Google Apps Script Web App URL
                  </label>
                  {lastSyncedAt && (
                    <span className="text-xs text-slate-500 font-tech tabular-nums">
                      সর্বশেষ সিঙ্ক: {new Date(lastSyncedAt).toLocaleString('bn-BD')}
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-tech text-slate-900 focus:outline-none focus:bg-white focus:border-amber-600"
                />
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveUrl}
                    className="min-h-[40px] px-3 sm:px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    URL সেভ করুন
                  </button>
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testLoading || !urlInput.trim()}
                    className="min-h-[40px] px-3 sm:px-3.5 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 border border-slate-300 text-xs sm:text-sm font-medium rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testLoading ? 'animate-spin' : ''}`} />
                    <span>সংযোগ পরীক্ষা</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePush}
                    disabled={syncStatus === SyncStatus.SYNCING || !webAppUrl}
                    className="min-h-[40px] px-3 sm:px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    শীটে পাঠান (Push)
                  </button>
                  <button
                    type="button"
                    onClick={handlePull}
                    disabled={syncStatus === SyncStatus.SYNCING || !webAppUrl}
                    className="min-h-[40px] px-3 sm:px-3.5 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 border border-slate-300 text-xs sm:text-sm font-medium rounded-lg cursor-pointer"
                  >
                    শীট থেকে আনুন (Pull)
                  </button>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  URL সেভ করা থাকলে প্রতিটি স্টক জমা বা ইস্যুর পর স্বয়ংক্রিয়ভাবে Google Sheet-এ সেভ হবে। ইন্টারনেট না থাকলে অফলাইন ক্যাশ কাজ করবে।
                </p>
              </div>

              <hr className="border-slate-200" />

              {/* Export & Backup Section */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  এক্সপোর্ট ও লোকাল ব্যাকআপ
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onExportStockCsv}
                    className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-700" />
                    <span>স্টক তালিকা (Excel CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportLogsCsv}
                    className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-amber-700" />
                    <span>লেনদেন লগ (Excel CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBackupJson}
                    className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FileJson className="w-4 h-4 text-slate-700" />
                    <span>ব্যাকআপ ডাউনলোড (JSON)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-slate-700" />
                    <span>ব্যাকআপ রিস্টোর (JSON)</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              </div>

              <hr className="border-slate-200" />

              {/* Clear All Store Data */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    সব স্টক ও লগ মুছুন
                  </h3>
                  <p className="text-xs text-slate-500">
                    অ্যাকাউন্টের সকল স্টক আইটেম ও লেনদেন লগ সম্পূর্ণভাবে মুছে ফেলুন
                  </p>
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>সব স্টক মুছুন</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onClearAllData();
                          setConfirmReset(false);
                          setStatusFeedback({
                            type: 'info',
                            message: 'সকল স্টক ও লগ মুছে ফেলা হয়েছে।',
                          });
                        } catch (err) {
                          setConfirmReset(false);
                          setStatusFeedback({
                            type: 'error',
                            message:
                              err instanceof Error ? err.message : 'স্টক ডেটা মুছে ফেলা যায়নি।',
                          });
                        }
                      }}
                      className="min-h-[38px] px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      নিশ্চিত মুছুন
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Google Apps Script Setup Guide */
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs sm:text-sm text-slate-700">
                <h3 className="font-bold text-slate-900">
                  Google Sheet সংযোগ করার ধাপসমূহ
                </h3>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    একটি নতুন <strong>Google Sheet</strong> তৈরি করুন (যেমন: <em>আল জাহিদ টেকনিক্যাল ট্রেনিং সেন্টার ইনভেন্টরি</em>)।
                  </li>
                  <li>
                    মেনু থেকে <strong>Extensions → Apps Script</strong> খুলুন।
                  </li>
                  <li>
                    আগের কোড মুছে নিচের সম্পূর্ণ <code>Code.gs</code> কোডটি পেস্ট করুন এবং <strong>Save (Ctrl+S)</strong> করুন।
                  </li>
                  <li>
                    উপরে ডানদিকে <strong>Deploy → New deployment</strong> ক্লিক করুন → Type: <strong>Web app</strong> নির্বাচন করুন।
                  </li>
                  <li>
                    <strong>Execute as:</strong> <code>Me</code> এবং <strong>Who has access:</strong>{' '}
                    <code>Anyone</code> সিলেক্ট করে <strong>Deploy</strong> করুন।
                  </li>
                  <li>
                    প্রাপ্ত <strong>Web App URL</strong> কপি করে <em>সিঙ্ক ও ব্যাকআপ</em> ট্যাবে পেস্ট ও সেভ করুন। প্রথমবার সিঙ্ক হলে স্বয়ংক্রিয়ভাবে{' '}
                    <code>Items</code> এবং <code>Logs</code> নামে দুটি ট্যাব তৈরি হবে।
                  </li>
                </ol>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                  <span className="text-xs font-semibold font-tech">Code.gs (Google Apps Script)</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[32px] px-3 py-1 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>কপি হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>কোড কপি করুন</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed">
                  <code>{GOOGLE_APPS_SCRIPT_CODE}</code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
