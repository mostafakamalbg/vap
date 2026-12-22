import React from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../context/PwaInstallContext';
import { isFosolSurokkhaHost, isPlatformPortalHost } from '../utils/domains';

function getInstallInstructions() {
  const isAppleMobile = /iPad|iPhone|iPod/.test(window.navigator.userAgent)
    || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  return isAppleMobile
    ? 'Safari-তে শেয়ার বোতাম চাপুন, তারপর “হোম স্ক্রিনে যোগ করুন” বেছে নিন।'
    : 'ব্রাউজারের মেনু (⋮) থেকে “অ্যাপ ইনস্টল করুন” বা “হোম স্ক্রিনে যোগ করুন” বেছে নিন।';
}

export default function PwaInstallTrigger({ variant, company }) {
  const {
    installed,
    instructionsTarget,
    promptError,
    requestInstall,
    dismissInstructions
  } = usePwaInstall();

  if (installed || isFosolSurokkhaHost() || isPlatformPortalHost()) return null;

  const showInstructions = instructionsTarget === variant;
  const isHeader = variant === 'header';

  if (isHeader) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => requestInstall(variant)}
          aria-label="অ্যাপ ইনস্টল করুন"
          title="অ্যাপ ইনস্টল করুন"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700 sm:px-3 sm:text-xs"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">অ্যাপ ইনস্টল করুন</span>
        </button>
        {showInstructions && (
          <div role="status" className="absolute right-0 top-full z-[60] mt-2 w-72 rounded-xl border border-emerald-100 bg-white p-3 text-xs text-slate-700 shadow-xl">
            <div className="flex items-start gap-2">
              <p className="flex-1 leading-5">{promptError || getInstallInstructions()}</p>
              <button type="button" onClick={dismissInstructions} aria-label="নির্দেশনা বন্ধ করুন" className="rounded p-1 text-slate-500 hover:bg-slate-100">
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50/70 p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm">
          <Smartphone aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-slate-800">{company?.shortName || company?.name || 'Business Management'}</h2>
          <p className="mt-0.5 text-xs text-slate-600">হোম স্ক্রিন থেকে দ্রুত ব্যবহার করুন</p>
        </div>
        <button
          type="button"
          onClick={() => requestInstall(variant)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-800"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
          অ্যাপ ইনস্টল করুন
        </button>
      </div>
      {showInstructions && (
        <div role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-white/80 px-3 py-2 text-xs leading-5 text-slate-700">
          <p className="flex-1">{promptError || getInstallInstructions()}</p>
          <button type="button" onClick={dismissInstructions} aria-label="নির্দেশনা বন্ধ করুন" className="rounded p-1 text-slate-500 hover:bg-slate-100">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}
