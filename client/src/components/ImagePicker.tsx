import { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { Button, InfoNote, compressImage } from './ui';
import { useSettings } from '../contexts/SettingsContext';

export function ImagePicker({
  file,
  onFile,
  onError,
  disabled,
}: {
  file: File | null;
  onFile: (file: File | null) => void;
  onError?: (message: string | null) => void;
  disabled?: boolean;
}) {
  const { t } = useSettings();
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFile = async (selected: File | undefined) => {
    if (!selected) return;
    setError(null);
    onError?.(null);
    setProcessing(true);
    try {
      const compressed = await compressImage(selected);
      onFile(compressed);
    } catch (processError) {
      const message =
        processError instanceof Error ? processError.message : 'The photo could not be prepared.';
      setError(message);
      onError?.(message);
    } finally {
      setProcessing(false);
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const remove = () => {
    onFile(null);
    setError(null);
    onError?.(null);
  };

  return (
    <div className="space-y-3">
      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => void handleFile(event.target.files?.[0])}
        disabled={disabled || processing}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={(event) => void handleFile(event.target.files?.[0])}
        disabled={disabled || processing}
      />

      {preview ? (
        <div className="overflow-hidden rounded-2xl border border-ink-200 bg-ink-50">
          <img src={preview} alt={t('nutrition.previewAlt')} className="max-h-80 w-full object-contain" />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-200 bg-white p-3">
            <p className="text-xs text-ink-500">
              {file ? `${Math.round(file.size / 1024)} KB · JPEG` : ''}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => galleryRef.current?.click()} disabled={disabled || processing}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                {t('nutrition.replace')}
              </Button>
              <Button variant="ghost" size="sm" onClick={remove} disabled={disabled || processing}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('nutrition.removeImage')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink-200 bg-ink-50/50 px-6 py-10 text-center">
          {processing ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-brand-600" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-ink-600">Preparing photo…</p>
            </>
          ) : (
            <>
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <ImageIcon className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink-800">{t('nutrition.scanTitle')}</p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-500">{t('nutrition.scanText')}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button variant="outline" size="sm" onClick={() => galleryRef.current?.click()} disabled={disabled}>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {t('nutrition.upload')}
                </Button>
                <Button variant="soft" size="sm" onClick={() => cameraRef.current?.click()} disabled={disabled}>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  {t('nutrition.capture')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800" role="alert">
          {error}
        </p>
      ) : null}

      <InfoNote tone="neutral" className="text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {t('nutrition.foodImagePrivacy')}
        </span>
      </InfoNote>
    </div>
  );
}
