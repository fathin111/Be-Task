import { BookOpen, Download, Eye } from 'lucide-react';
import { useState } from 'react';
import { triggerAuthenticatedDownload } from '../lib/api';
import { getCoursePastel } from '../lib/pastel';
import type { MahasiswaCourse } from '../types';
import { PdfPreviewModal, type PreviewableSubmission } from './PdfPreviewModal';

interface MahasiswaRpsViewProps {
  courses: MahasiswaCourse[];
}

export function MahasiswaRpsView({ courses }: MahasiswaRpsViewProps) {
  const [previewItem, setPreviewItem] = useState<PreviewableSubmission | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--bt-text-muted)]">Rencana Pembelajaran Semester · Kelas MPI 3B</p>
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
          RPS per Mata Kuliah
        </h2>
      </div>

      {courses.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white border border-[var(--bt-border)] text-center">
          <p className="text-base font-semibold text-[var(--bt-text)]">Belum ada mata kuliah yang terdaftar.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {courses.map((c, idx) => {
            const pastel = getCoursePastel(idx);
            return (
            <div
              key={c.id}
              className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: pastel.tileBg, color: pastel.tileText }}
                >
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold" style={{ color: pastel.tileText }}>
                    {c.code} · {c.lecturerName}
                  </p>
                  <h3 className="text-lg font-bold text-[var(--bt-text)] mt-0.5">{c.name}</h3>
                  {c.pjStudentName && (
                    <p className="text-xs text-[var(--bt-text-muted)] mt-1">PJ Mata Kuliah: {c.pjStudentName}</p>
                  )}
                </div>
              </div>

              {c.hasRps ? (
                <div className="space-y-3 pt-3 border-t border-[var(--bt-border)]">
                  <p className="text-xs font-mono text-[var(--bt-text-muted)] truncate">
                    {c.rpsOriginalName || `RPS_${c.code}.pdf`}
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewItem({
                          submissionId: c.id,
                          customUrl: `/api/courses/${c.id}/rps/file`,
                          customDownloadUrl: `/api/courses/${c.id}/rps/file?download=1`,
                          title: `RPS — ${c.code} ${c.name}`,
                          subtitle: c.lecturerName,
                          originalFilename: c.rpsOriginalName || `RPS_${c.code}.pdf`,
                        })
                      }
                      className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      style={{ backgroundColor: 'var(--bt-accent)' }}
                    >
                      <Eye className="w-4 h-4" />
                      <span>Lihat RPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerAuthenticatedDownload(
                          `/api/courses/${c.id}/rps/file?download=1`,
                          c.rpsOriginalName || `RPS_${c.code}.pdf`
                        )
                      }
                      className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white hover:bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)] inline-flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-3 border-t border-[var(--bt-border)] flex items-center gap-2 text-xs text-[var(--bt-text-muted)]">
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>RPS belum diunggah oleh dosen atau PJ mata kuliah.</span>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      {previewItem && (
        <PdfPreviewModal
          items={[previewItem]}
          currentIndex={0}
          onChangeIndex={() => {}}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </div>
  );
}
