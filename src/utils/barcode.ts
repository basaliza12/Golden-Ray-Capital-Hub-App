// Pure TypeScript Code-39 Barcode Generator for SACCO Member ID & Status Verification
// Supports uppercase alphanumeric characters and '-', '.', ' ', '$', '/', '+', '%'

const CODE39_PATTERNS: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn', // Start / Stop guard character
};

export interface BarcodeSegment {
  x: number;
  width: number;
  isBar: boolean;
}

export function sanitizeCode39Value(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '');
  return cleaned || 'GRCH-MEMBER';
}

export function buildMemberStatusBarcodeValue(memberId: string, status: string): string {
  const cleanId = sanitizeCode39Value(memberId);
  const statusCode = sanitizeCode39Value(status).slice(0, 12);
  return `${cleanId}-${statusCode}`;
}

/**
 * Generates horizontal bar segments and total unit width for a Code-39 barcode.
 */
export function generateCode39Bars(rawValue: string): {
  encodedText: string;
  totalUnits: number;
  bars: BarcodeSegment[];
} {
  const safeValue = sanitizeCode39Value(rawValue);
  const fullText = `*${safeValue}*`;
  const narrow = 1;
  const wide = 2.6;
  const interCharGap = 1;

  const bars: BarcodeSegment[] = [];
  let cursor = 0;

  for (let i = 0; i < fullText.length; i += 1) {
    const ch = fullText[i];
    const pattern = CODE39_PATTERNS[ch] || CODE39_PATTERNS['-'];
    for (let j = 0; j < pattern.length; j += 1) {
      const isBar = j % 2 === 0;
      const w = pattern[j] === 'w' ? wide : narrow;
      if (isBar) {
        bars.push({ x: cursor, width: w, isBar: true });
      }
      cursor += w;
    }
    if (i < fullText.length - 1) {
      cursor += interCharGap;
    }
  }

  return {
    encodedText: safeValue,
    totalUnits: cursor,
    bars,
  };
}
