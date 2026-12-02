import { Camera, ScanBarcode, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanDetected: (code: string) => void;
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onScanDetected,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const onScanRef = useRef(onScanDetected);
  onScanRef.current = onScanDetected;

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setManualCode('');
    setCameraNotice(null);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    const startCameraAutomatically = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraNotice('স্ক্যানার বা নিচের বক্সে বারকোড দিন।');
        return;
      }

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
        .BarcodeDetector;
      if (!Detector) {
        setCameraNotice('হ্যান্ডহেল্ড স্ক্যানার দিয়ে স্ক্যান করুন অথবা নিচে বারকোড লিখুন।');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        setCameraActive(true);

        window.setTimeout(async () => {
          const videoEl = videoRef.current;
          if (!videoEl || cancelled) return;
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});

          const detector = new Detector({
            formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
          });

          let scanning = true;
          let lastTick = 0;

          const scanFrame = async (timestamp: number) => {
            if (!scanning || cancelled || !streamRef.current) return;
            if (timestamp - lastTick >= 200 && videoEl.readyState >= 2) {
              lastTick = timestamp;
              try {
                const results = await detector.detect(videoEl);
                const firstCode = results.find((r) => r.rawValue && r.rawValue.trim())?.rawValue;
                if (firstCode) {
                  scanning = false;
                  stopCamera();
                  onScanRef.current(firstCode.trim());
                  return;
                }
              } catch {
                // Ignore single frame detection error
              }
            }
            rafRef.current = requestAnimationFrame(scanFrame);
          };

          rafRef.current = requestAnimationFrame(scanFrame);
        }, 60);
      } catch {
        if (!cancelled) {
          stopCamera();
          setCameraNotice('ক্যামেরা চালু করা যায়নি — স্ক্যানার বা নিচের বক্সে বারকোড দিন।');
        }
      }
    };

    void startCameraAutomatically();

    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    stopCamera();
    onScanDetected(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <h2 id="scanner-modal-title" className="text-base font-bold text-slate-900">
              বারকোড স্ক্যান
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cameraActive ? (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-200 aspect-video">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-10 top-1/2 -translate-y-1/2 h-0.5 bg-amber-400/90" />
              <div className="absolute bottom-2 inset-x-0 text-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/75 text-white text-xs">
                  <Camera className="w-3.5 h-3.5 text-amber-400" />
                  বারকোড ক্যামেরার সামনে ধরুন
                </span>
              </div>
            </div>
          ) : (
            cameraNotice && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                {cameraNotice}
              </p>
            )
          )}

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="বারকোড স্ক্যান বা লিখুন..."
              className="flex-1 min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-tech text-slate-900 focus:outline-none focus:bg-white focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              দেখুন
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
