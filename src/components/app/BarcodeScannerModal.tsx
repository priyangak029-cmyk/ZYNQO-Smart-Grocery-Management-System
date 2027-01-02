import React, { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';
import type { Language } from '../../types';

interface BarcodeScannerModalProps {
  title?: string;
  subtitle?: string;
  language: Language;
  onDetected: (code: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

function playBeep(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1046;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // Ignore audio errors on muted devices
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  title,
  subtitle,
  language,
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [manualCode, setManualCode] = useState('');
  const [cameraState, setCameraState] = useState<'initializing' | 'active' | 'unsupported' | 'denied'>('initializing');
  const [cameraNote, setCameraNote] = useState('');

  const isTa = language === 'ta';

  const emitCode = (raw: string) => {
    const cleaned = raw.trim().toUpperCase();
    if (!cleaned || handledRef.current) return;
    handledRef.current = true;
    playBeep();
    onDetected(cleaned);
  };

  useEffect(() => {
    inputRef.current?.focus();
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;

    const startScanner = async () => {
      const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('unsupported');
        setCameraNote(
          isTa
            ? 'இந்த உலாவியில் கேமரா அணுகல் இல்லை. USB ஸ்கேனர் அல்லது குறியீட்டை நேரடியாக உள்ளிடவும்.'
            : 'Camera access is not available in this browser. Use a USB scanner or type the barcode below.'
        );
        return;
      }

      if (!DetectorCtor) {
        setCameraState('unsupported');
        setCameraNote(
          isTa
            ? 'நேரடி கேமரா பார்கோடு வாசிப்பு Chrome/Edge/Android-இல் கிடைக்கும். USB ஸ்கேனர் அல்லது கீழே தட்டச்சு செய்யலாம்.'
            : 'Live camera barcode scanning works on Chrome, Edge, and Android. You can still use a USB scanner or enter the code below.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        setCameraState('active');

        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });

        let lastScanTime = 0;
        const scanLoop = async (ts: number) => {
          if (stopped || handledRef.current) return;
          if (video && video.readyState >= 2 && ts - lastScanTime > 160) {
            lastScanTime = ts;
            try {
              const codes = await detector.detect(video);
              const found = codes.find((c) => c.rawValue && c.rawValue.trim().length > 0)?.rawValue;
              if (found) {
                emitCode(found);
                return;
              }
            } catch {
              // Ignore transient frame decode errors
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch {
        if (!stopped) {
          setCameraState('denied');
          setCameraNote(
            isTa
              ? 'கேமரா அனுமதி மறுக்கப்பட்டது. USB ஸ்கேனர் அல்லது கீழே பார்கோடு எண்ணை உள்ளிடவும்.'
              : 'Camera permission was blocked. Allow camera access or use a USB scanner / enter the barcode below.'
          );
        }
      }
    };

    startScanner();

    return () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [isTa]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    emitCode(manualCode);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064E3B] flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-slate-900 truncate">
                {title || (isTa ? 'பார்கோடு ஸ்கேன்' : 'Scan Barcode')}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {subtitle || (isTa ? 'கேமரா அல்லது USB ஸ்கேனர் பயன்படுத்தவும்' : 'Use camera or USB handheld scanner')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cameraState === 'active' || cameraState === 'initializing' ? (
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-video border border-slate-200">
              <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-3/4 h-24 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
              <div className="absolute bottom-2 inset-x-0 text-center">
                <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-950/75 text-[11px] font-medium text-white">
                  {cameraState === 'initializing'
                    ? isTa
                      ? 'கேமரா திறக்கிறது...'
                      : 'Starting camera...'
                    : isTa
                      ? 'பார்கோடை சட்டத்திற்குள் பிடிக்கவும்'
                      : 'Hold barcode inside the frame'}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 flex items-start gap-2.5">
              <Camera className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <p>{cameraNote}</p>
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Keyboard className="w-3.5 h-3.5 text-emerald-700" />
              {isTa ? 'USB ஸ்கேனர் அல்லது பார்கோடு எண்' : 'USB Scanner / Manual Barcode'}
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 8901058852424 or ZYN-1001"
                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular uppercase focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="h-10 px-4 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl disabled:opacity-40 whitespace-nowrap"
              >
                {isTa ? 'உள்ளீடு' : 'Use Code'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {isTa
                ? 'USB ஸ்கேனர் இணைக்கப்பட்டிருந்தால், நேரடியாக பார்கோடை ஸ்கேன் செய்தாலே தானாக சேரும்.'
                : 'Tip: With a USB barcode gun plugged in, just pull the trigger—it types and submits automatically.'}
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};
