import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Save, Server, X } from 'lucide-react';
import {
  getDefaultApiBaseUrl,
  isNativeApp,
  normalizeServerUrl,
} from '../services/api.js';

export default function ServerSettingsModal({
  open,
  serverUrl,
  onSave,
  onClose,
}) {
  const native = isNativeApp();
  const [value, setValue] = useState(serverUrl || '');
  const [validationError, setValidationError] = useState(null);

  useEffect(() => {
    if (open) {
      setValue(serverUrl || '');
      setValidationError(null);
    }
  }, [open, serverUrl]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const defaultBase = getDefaultApiBaseUrl();

  const handleSubmit = (event) => {
    event.preventDefault();
    const normalized = normalizeServerUrl(value);
    if (normalized && !/^https?:\/\//i.test(normalized) && !normalized.startsWith('/')) {
      setValidationError('URL harus diawali http:// atau https://.');
      return;
    }
    if (native && !normalized) {
      setValidationError('URL server wajib diisi pada aplikasi Android.');
      return;
    }
    onSave(normalized);
  };

  const handleReset = () => {
    setValue(defaultBase);
    setValidationError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="server-settings-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#11161d]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Server className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2
                id="server-settings-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Pengaturan Server
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {native
                  ? 'Masukkan URL backend cloud FastAPI Anda.'
                  : 'Opsional: arahkan ke backend FastAPI lain.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Tutup pengaturan server"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="server-url-input"
              className="text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              Server URL
            </label>
            <input
              id="server-url-input"
              type="url"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck="false"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="https://nama-space.hf.space"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            {validationError ? (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {validationError}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Contoh: <code className="font-mono">https://nama-space.hf.space</code> atau{' '}
                <code className="font-mono">https://unduhmedia.onrender.com</code>.
                {!native && (
                  <>
                    {' '}Kosongkan untuk memakai alamat relatif <code className="font-mono">/api</code>{' '}
                    pada server yang sama.
                  </>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Pakai Default</span>
            </button>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Tersimpan di perangkat
            </span>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
            >
              <Save className="h-4 w-4" />
              <span>Simpan</span>
            </button>
          </div>

          <p className="flex items-start gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>
              Pastikan backend mengizinkan origin aplikasi Android
              (<code className="font-mono">http://localhost</code>,{' '}
              <code className="font-mono">https://localhost</code>,{' '}
              <code className="font-mono">capacitor://localhost</code>).
            </span>
          </p>
        </form>
      </div>
    </div>
  );
}
