import React, { useEffect, useRef, useState } from 'react';
import Quagga from '@ericblade/quagga2';
import { X, Camera, Keyboard, Aperture } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
  title?: string;
  continuous?: boolean;
  scanFeedback?: string | null;
  footerAction?: React.ReactNode;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1040;
    gain.gain.value = 0.12;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close().catch(() => {});
    }, 100);
  } catch {
    // ignore audio errors
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  title = 'Scan Barcode',
  continuous = false,
  scanFeedback,
  footerAction,
}: BarcodeScannerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [lastDetected, setLastDetected] = useState<string | null>(null);
  const [statusText, setStatusText] = useState('Starting camera…');

  const emitBarcode = (raw: string) => {
    const code = raw.trim();
    if (!code) return;

    const now = Date.now();
    if (lastScannedRef.current.code === code && now - lastScannedRef.current.time < 1000) {
      return;
    }

    lastScannedRef.current = { code, time: now };
    setLastDetected(code);
    playBeep();
    if (navigator.vibrate) {
      navigator.vibrate(80);
    }

    onScanRef.current(code);
    if (!continuous) {
      onCloseRef.current();
    }
  };

  useEffect(() => {
    if (!open || !containerRef.current) return;
    setError(null);
    setManualCode('');
    setLastDetected(null);
    setStatusText('Starting camera…');

    let active = true;
    let started = false;
    let detectorTimer: number | null = null;
    let directStream: MediaStream | null = null;

    const DetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector;
    }).BarcodeDetector;
    const nativeDetector = DetectorCtor
      ? new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        })
      : null;

    const handleDetected = (data: { codeResult?: { code?: string | null } }) => {
      if (!active) return;
      const code = data?.codeResult?.code?.trim();
      if (code) emitBarcode(code);
    };

    // Fast path: When hardware BarcodeDetector is available (Android Chrome), skip Quagga2 completely to save CPU
    if (nativeDetector) {
      navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            // Request continuous autofocus on Android rear cameras
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          },
          audio: false,
        })
        .then(async (stream) => {
          if (!active || !containerRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          directStream = stream;
          const video = document.createElement('video');
          video.setAttribute('playsinline', 'true');
          video.muted = true;
          video.srcObject = stream;
          containerRef.current.innerHTML = '';
          containerRef.current.appendChild(video);
          await video.play();
          if (!active) return;

          setStatusText('Fast Scan Active ⚡ Point at barcode');

          const runNative = async () => {
            if (!active) return;
            if (video.readyState >= 2) {
              try {
                const found = await nativeDetector.detect(video);
                if (found.length > 0 && found[0].rawValue) {
                  emitBarcode(found[0].rawValue);
                }
              } catch {
                // ignore frame error
              }
            }
            if (active) {
              detectorTimer = window.setTimeout(runNative, 90);
            }
          };
          detectorTimer = window.setTimeout(runNative, 90);
        })
        .catch((err) => {
          if (!active) return;
          const msg = String(err?.message || err || '').toLowerCase();
          if (msg.includes('permission') || msg.includes('notallowed')) {
            setError('Camera permission denied. Allow camera access or use "Take Photo to Scan" below.');
          } else {
            setError('Live camera unavailable. Use "Take Photo to Scan" or type the barcode below.');
          }
        });
    } else {
      // Fallback path (browsers without BarcodeDetector): use Quagga2
      Quagga.init(
        {
          inputStream: {
            type: 'LiveStream',
            target: containerRef.current,
            constraints: {
              facingMode: 'environment',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          locator: {
            patchSize: 'medium',
            halfSample: false,
          },
          numOfWorkers: 0,
          frequency: 12,
          decoder: {
            readers: [
              'ean_reader',
              'ean_8_reader',
              'upc_reader',
              'upc_e_reader',
              'code_128_reader',
            ],
          },
          locate: true,
        },
        (err) => {
          if (!active) return;
          if (err) {
            const msg = String(err?.message || err || '').toLowerCase();
            if (msg.includes('permission') || msg.includes('notallowed')) {
              setError('Camera permission denied. Allow camera access or use "Take Photo to Scan" below.');
            } else {
              setError('Live camera unavailable. Use "Take Photo to Scan" or type the barcode below.');
            }
            return;
          }
          started = true;
          Quagga.start();
          Quagga.onDetected(handleDetected);
          setStatusText('Scanning… Point camera at barcode');
        }
      );
    }

    return () => {
      active = false;
      if (detectorTimer !== null) window.clearTimeout(detectorTimer);
      if (directStream) {
        directStream.getTracks().forEach((t) => t.stop());
      }
      Quagga.offDetected(handleDetected);
      if (started) {
        try {
          Quagga.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [open, continuous]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusText('Reading photo…');

    try {
      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector;
      }).BarcodeDetector;

      if (DetectorCtor) {
        const bitmap = await createImageBitmap(file);
        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });
        const found = await detector.detect(bitmap);
        bitmap.close();
        if (found.length > 0 && found[0].rawValue) {
          emitBarcode(found[0].rawValue);
          return;
        }
      }

      // Fallback: Quagga decodeSingle on the captured image
      const url = URL.createObjectURL(file);
      Quagga.decodeSingle(
        {
          src: url,
          numOfWorkers: 0,
          locate: true,
          locator: { patchSize: 'large', halfSample: false },
          decoder: {
            readers: [
              'ean_reader',
              'ean_8_reader',
              'upc_reader',
              'upc_e_reader',
              'code_128_reader',
            ],
          },
        },
        (result) => {
          URL.revokeObjectURL(url);
          const code = result?.codeResult?.code?.trim();
          if (code) {
            emitBarcode(code);
          } else {
            setStatusText('Could not read barcode from photo. Try closer & clearer light.');
          }
        }
      );
    } catch {
      setStatusText('Could not read photo. Try typing the barcode below.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    emitBarcode(code);
    setManualCode('');
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-sheet slide-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Camera size={20} className="text-slate-800" />
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 text-slate-500 active:scale-90 transition-transform"
          >
            <X size={18} />
          </button>
        </div>

        {/* Camera Viewfinder */}
        <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-[4/3] mb-3 flex items-center justify-center">
          <div
            ref={containerRef}
            className="w-full h-full [&>video]:w-full [&>video]:h-full [&>video]:object-cover [&>canvas]:hidden"
          />
          {!error && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-4/5 h-36 border-2 border-emerald-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] relative">
                <div className="absolute left-2 right-2 top-1/2 h-0.5 bg-emerald-400/80 animate-pulse" />
              </div>
            </div>
          )}
          {(scanFeedback || lastDetected) && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 max-w-[92%] truncate bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow">
              {scanFeedback || `Detected: ${lastDetected}`}
            </div>
          )}
          {error && (
            <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center p-6 text-center">
              <Camera size={32} className="text-slate-400 mb-3" />
              <p className="text-sm text-slate-200">{error}</p>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 text-center mb-3">
          {error ? 'Use photo scan or enter barcode manually below.' : statusText}
        </p>

        {/* Native Phone Camera Photo Scan */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full mb-3 py-3 px-4 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform border border-emerald-200"
        >
          <Aperture size={18} />
          <span>Take Photo to Scan (Autofocus)</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handlePhotoCapture}
        />

        {/* Manual fallback */}
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input-field pl-10 py-3 text-sm"
              placeholder="Or type barcode number…"
              inputMode="numeric"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-secondary px-5">
            Find
          </button>
        </form>
        {footerAction && <div className="mt-3">{footerAction}</div>}
      </div>
    </div>
  );
}
