import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, ImageUp, X } from 'lucide-react';

interface QrScannerModalProps {
  isOpen: boolean;
  customerName: string;
  onClose: () => void;
  onQrDecoded: (qrCode: string) => Promise<void>;
}

export function QrScannerModal({
  isOpen,
  customerName,
  onClose,
  onQrDecoded,
}: QrScannerModalProps) {
  const scannerRegionId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittedRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    submittedRef.current = false;
    setCameraError(null);
    setScanError(null);
    setIsVerifying(false);

    const scanner = new Html5Qrcode(scannerRegionId);
    scannerRef.current = scanner;

    const startCamera = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            if (cancelled || submittedRef.current) return;
            submittedRef.current = true;
            setIsVerifying(true);
            setScanError(null);
            try {
              await onQrDecoded(decodedText);
            } catch (err) {
              submittedRef.current = false;
              setIsVerifying(false);
              setScanError(
                err instanceof Error ? err.message : 'QR verification failed.'
              );
            }
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? 'Camera access unavailable. You can upload a QR image file below to verify.'
              : 'Unable to start camera.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      const active = scannerRef.current;
      scannerRef.current = null;
      if (active) {
        active
          .stop()
          .catch(() => undefined)
          .finally(() => {
            try {
              active.clear();
            } catch {
              // Ignore clear errors if already unmounted
            }
          });
      }
    };
  }, [isOpen, scannerRegionId, onQrDecoded]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setIsVerifying(true);
    try {
      const reader =
        scannerRef.current || new Html5Qrcode(`${scannerRegionId}_file`);
      const decodedText = await reader.scanFile(file, false);
      await onQrDecoded(decodedText);
    } catch (err) {
      setIsVerifying(false);
      setScanError(
        err instanceof Error
          ? err.message
          : 'Could not read a valid QR code from that image.'
      );
    } finally {
      e.target.value = '';
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
    >
      <div className="w-full max-w-md bg-[#121720] border border-white/15 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Inside 50m Geofence · Camera Ready</span>
            </div>
            <h2
              id="qr-scanner-title"
              className="font-display text-xl font-bold text-white"
            >
              Scan Customer QR Code
            </h2>
            <p className="text-xs text-slate-400">{customerName}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-white/5 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative rounded-2xl overflow-hidden bg-[#0A0D12] border border-white/10 min-h-[260px] flex items-center justify-center">
          <div id={scannerRegionId} className="w-full" />
          {cameraError && (
            <div className="p-6 text-center space-y-2">
              <Camera className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs text-slate-300 leading-relaxed">
                {cameraError}
              </p>
            </div>
          )}
          {isVerifying && (
            <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
              <div className="text-sm font-semibold text-amber-300">
                Verifying QR Stamp...
              </div>
            </div>
          )}
        </div>

        {scanError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200"
          >
            {scanError}
          </div>
        )}

        {/* Hidden fallback div for file scan if camera failed */}
        <div id={`${scannerRegionId}_file`} className="hidden" />

        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isVerifying}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <ImageUp className="w-4 h-4 text-amber-400" />
            <span>Upload QR Code Image</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 rounded-xl text-slate-400 hover:text-white text-sm font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
