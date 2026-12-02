import { CheckCircle2, Flame, Lock, ShieldCheck } from 'lucide-react';

interface AuthGateProps {
  onSignInWithGoogle: () => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
}

export function AuthGate({ onSignInWithGoogle, isLoading, errorMessage }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              আল জাহিদ টেকনিক্যাল ট্রেনিং সেন্টার
            </h1>
            <p className="text-xs text-slate-500">ইনভেন্টরি ও স্টক ম্যানেজমেন্ট</p>
          </div>
        </div>

        {/* Intro */}
        <div className="space-y-1.5">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            জিমেইল দিয়ে অ্যাকাউন্ট খুলুন বা লগইন করুন
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            আপনার স্টোরের সকল মালামাল ও লেনদেন নিরাপদভাবে সংরক্ষণের জন্য যাচাইকৃত জিমেইল (Google) অ্যাকাউন্ট দিয়ে প্রবেশ করুন।
          </p>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs sm:text-sm text-red-800 font-medium"
          >
            {errorMessage}
          </div>
        )}

        {/* Google Sign-In Button */}
        <button
          type="button"
          onClick={() => void onSignInWithGoogle()}
          disabled={isLoading}
          className="w-full min-h-[46px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-3 cursor-pointer"
        >
          <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
              <path
                fill="#34A853"
                d="M3.5 7.4l3.2 2.3C7.5 7.7 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z"
              />
              <path
                fill="#FBBC05"
                d="M12 21.6c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.5 8.8 5.5z"
              />
              <path
                fill="#4285F4"
                d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.2-1 2.2-2.1 2.9l3 2.5c1.8-1.6 2.8-4.1 2.8-7.7z"
              />
            </svg>
          </span>
          <span>{isLoading ? 'যাচাই করা হচ্ছে...' : 'জিমেইল (Google) দিয়ে চালিয়ে যান'}</span>
        </button>

        {/* High Security Safeguards List */}
        <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>শুধুমাত্র যাচাইকৃত জিমেইল অ্যাকাউন্টেই প্রবেশাধিকার</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <span>প্রতিটি অ্যাকাউন্টের স্টক ও হিসাব সম্পূর্ণ আলাদা ও সুরক্ষিত</span>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>লেনদেনের লগ পরিবর্তন-রোধী ও ডাটাবেজ লেভেলে যাচাইকৃত</span>
          </div>
        </div>
      </div>
    </div>
  );
}
