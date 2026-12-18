export const light = {
  primary: '#2563EB', onPrimary: '#FFFFFF', accent: '#2563EB', navy: '#1E3A8A',
  bg: '#F5F8FF', card: '#FFFFFF', text: '#172554', textMuted: '#55657D',
  border: '#E2E8F0', chip: '#EFF6FF', success: '#16A34A',
  warningText: '#B45309', warningBg: '#FEF3C7', error: '#DC2626', errorBg: '#FEE2E2',
};
export type Colors = { [K in keyof typeof light]: string };
export const dark: Colors = {
  primary: '#2563EB', onPrimary: '#FFFFFF', accent: '#60A5FA', navy: '#93C5FD',
  bg: '#0B1220', card: '#141F38', text: '#E8EEFF', textMuted: '#9FB0D3',
  border: '#26355A', chip: '#1B2A4D', success: '#22C55E',
  warningText: '#FBBF24', warningBg: '#3A2A08', error: '#F87171', errorBg: '#3F1D1D',
};
