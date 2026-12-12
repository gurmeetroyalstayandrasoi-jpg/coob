import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Maximize2, QrCode, X } from 'lucide-react';
import type { OlaQrConfig } from '../types/driver';

interface OlaQrSectionProps {
  olaQr: OlaQrConfig;
}

export function OlaQrSection({ olaQr }: OlaQrSectionProps) {
  const [generatedUrl, setGeneratedUrl] = useState<string>('');
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function build() {
      if (olaQr.customImageDataUrl) {
        setGeneratedUrl('');
        return;
      }
      try {
        const url = await QRCode.toDataURL(olaQr.qrValue, {
          width: 360,
          margin: 2,
          color: { dark: '#0A0D12', light: '#FFFFFF' },
        });
        if (!cancelled) {
          setGeneratedUrl(url);
        }
      } catch {
        if (!cancelled) {
          setGeneratedUrl('');
        }
      }
    }
    void build();
    return () => {
      cancelled = true;
    };
  }, [olaQr]);

  const activeQrSrc = olaQr.customImageDataUrl || generatedUrl;

  function handleDownload() {
    if (!activeQrSrc) return;
    const link = document.createElement('a');
    link.href = activeQrSrc;
    link.download = 'ola-qr-code.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <>
      <section
        aria-label="Driver and Admin only Ola QR Code"
        className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>Driver / Admin Only · Ola QR Code</span>
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              {olaQr.title}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {olaQr.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-5 bg-[#0A0D12] border border-white/10 rounded-2xl p-4 sm:p-5">
          <div className="w-48 h-48 sm:w-52 sm:h-52 rounded-2xl bg-white p-2.5 flex items-center justify-center shrink-0 shadow-lg">
            {activeQrSrc ? (
              <img
                src={activeQrSrc}
                alt={`Ola QR code for ${olaQr.title}`}
                className="w-full h-full object-contain rounded-lg"
              />
            ) : (
              <div className="text-xs text-slate-500">Generating QR...</div>
            )}
          </div>

          <div className="flex-1 w-full space-y-3 text-center sm:text-left">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">
                Show From Your Device When Needed
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Protected inside Driver &amp; Admin login only. Present this QR code on your screen when a passenger needs to scan.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsFullscreenOpen(true)}
                disabled={!activeQrSrc}
                className="min-h-[46px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Maximize2 className="w-4 h-4 shrink-0" />
                <span>Full-Screen Scan</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={!activeQrSrc}
                className="min-h-[46px] px-4 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Save QR</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {isFullscreenOpen && activeQrSrc && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen Ola QR code"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                Ola QR Code
              </span>
              <button
                type="button"
                onClick={() => setIsFullscreenOpen(false)}
                aria-label="Close full-screen Ola QR"
                className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="font-display text-xl font-bold text-slate-900">
                {olaQr.title}
              </h3>
              <p className="text-xs text-slate-600">{olaQr.subtitle}</p>
            </div>

            <img
              src={activeQrSrc}
              alt={`Full-screen Ola QR code for ${olaQr.title}`}
              className="w-64 h-64 mx-auto object-contain rounded-2xl border border-slate-200 p-2"
            />

            <button
              type="button"
              onClick={() => setIsFullscreenOpen(false)}
              className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
