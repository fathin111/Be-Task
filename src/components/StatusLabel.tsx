import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type { SubmissionStatus } from '../types';

interface StatusLabelProps {
  status: SubmissionStatus;
  compact?: boolean;
}

export function StatusLabel({ status, compact = false }: StatusLabelProps) {
  if (status === 'sudah') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Sudah' : 'Sudah Terkumpul'}</span>
      </span>
    );
  }
  if (status === 'terlambat') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Terlambat</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-700 whitespace-nowrap shrink-0">
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{compact ? 'Belum' : 'Belum Terkumpul'}</span>
    </span>
  );
}
