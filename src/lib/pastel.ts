export interface PastelTone {
  tileBg: string;
  tileText: string;
  softSurface: string;
}

const COURSE_PASTELS: PastelTone[] = [
  { tileBg: '#E0E7FF', tileText: '#3730A3', softSurface: '#F5F7FF' }, // pastel indigo
  { tileBg: '#D1FAE5', tileText: '#065F46', softSurface: '#F2FCF7' }, // pastel mint
  { tileBg: '#FEF3C7', tileText: '#92400E', softSurface: '#FFFBEB' }, // pastel amber
  { tileBg: '#FCE7F3', tileText: '#9D174D', softSurface: '#FDF4F8' }, // pastel rose
  { tileBg: '#E0F2FE', tileText: '#075985', softSurface: '#F3FAFF' }, // pastel sky
  { tileBg: '#EDE9FE', tileText: '#5B21B6', softSurface: '#F8F6FF' }, // pastel violet
];

export function getCoursePastel(index: number): PastelTone {
  return COURSE_PASTELS[Math.abs(index) % COURSE_PASTELS.length];
}
