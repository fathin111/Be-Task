import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchAuthenticatedBlobUrl, formatFileSize, formatIndonesianDateTime } from '../lib/api';
import { StatusLabel } from './StatusLabel';

export interface PreviewableSubmission {
  submissionId: number;
  customUrl?: string;
  customDownloadUrl?: string;
  title: string;
  subtitle: string;
  originalFilename: string;
  fileSize?: number;
  uploadedAt?: string;
  status?: 'sudah' | 'terlambat';
}

interface PdfPreviewModalProps {
  items: PreviewableSubmission[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export function PdfPreviewModal({ items, currentIndex, onChangeIndex, onClose }: PdfPreviewModalProps) {
  const current = items[currentIndex];
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const previewUrl = current ? current.customUrl || `/api/submissions/${current.submissionId}/file` : '';
  const downloadUrl = current
    ? current.customDownloadUrl || `/api/submissions/${current.submissionId}/file?download=1`
    : '';

  useEffect(() => {
    if (!current) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);

    fetchAuthenticatedBlobUrl(previewUrl)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat PDF.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && currentIndex > 0) onChangeIndex(currentIndex - 1);
      if (e.key === 'ArrowRight' && currentIndex < items.length - 1) onChangeIndex(currentIndex + 1);
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [currentIndex, items.length, onChangeIndex, onClose]);

  if (!current) return null;

  async function handleDownload() {
    if (!current) return;
    setDownloading(true);
    try {
      const url = await fetchAuthenticatedBlobUrl(downloadUrl);
      const a = document.createElement('a');
      a.href = url;
      a.download = current.originalFilename || 'dokumen.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignore
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/70 backdrop-blur-sm md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Dokumen PDF"
    >
      <div className="flex flex-col w-full h-full max-w-6xl mx-auto bg-white md:rounded-3xl overflow-hidden border border-[var(--bt-border)]">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 px-4 py-3.5 md:px-6 md:py-4 border-b border-[var(--bt-border)] bg-[var(--bt-surface)]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-base md:text-lg font-bold text-[var(--bt-text)] truncate">{current.title}</h3>
              {current.status && <StatusLabel status={current.status} compact />}
            </div>
            <p className="text-xs md:text-sm text-[var(--bt-text-muted)] mt-0.5 truncate">
              {current.subtitle}
              {current.uploadedAt ? (
                <>
                  {' '}
                  · <span className="font-mono tabular-nums">{formatIndonesianDateTime(current.uploadedAt)}</span>
                </>
              ) : null}
              {current.fileSize ? (
                <>
                  {' '}
                  · <span className="font-mono tabular-nums">{formatFileSize(current.fileSize)}</span>
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-muted)] hover:text-[var(--bt-text)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* PDF Viewport */}
        <div className="flex-1 relative bg-[var(--bt-surface-muted)] overflow-hidden">
          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <FileText className="w-10 h-10 animate-pulse text-[var(--bt-text-muted)]" />
              <p className="text-sm font-medium text-[var(--bt-text-muted)]">Memuat dokumen PDF...</p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm font-semibold text-rose-700">{error}</p>
            </div>
          )}

          {!loading && !error && blobUrl && (
            <iframe src={blobUrl} title={current.originalFilename} className="w-full h-full border-0 bg-white" />
          )}
        </div>

        {/* Bottom Ergonomic Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6 md:py-4 border-t border-[var(--bt-border)] bg-white">
          {items.length > 1 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex <= 0}
                onClick={() => onChangeIndex(currentIndex - 1)}
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>

              <span className="px-2.5 text-sm font-mono tabular-nums font-semibold text-[var(--bt-text-muted)] whitespace-nowrap">
                {currentIndex + 1} / {items.length}
              </span>

              <button
                type="button"
                disabled={currentIndex >= items.length - 1}
                onClick={() => onChangeIndex(currentIndex + 1)}
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="text-xs font-mono text-[var(--bt-text-muted)] truncate max-w-[200px] sm:max-w-sm">
              {current.originalFilename}
            </div>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {blobUrl && (
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                <span className="hidden sm:inline">Buka Penuh</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="min-h-[48px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Mengunduh...' : 'Unduh PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
