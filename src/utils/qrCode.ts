import QRCode from 'qrcode';

/**
 * Generates a high-contrast black-on-white QR code PNG Data URL encoding the raw Member ID
 * so any standard mobile camera scanner can read and check in the member directly at SACCO meetings.
 */
export async function generateMemberQrDataUrl(memberId: string, width = 220): Promise<string> {
  const payload = (memberId || '').trim();
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

/**
 * Generates an inline SVG string for crisp printable high-contrast QR rendering.
 */
export async function generateMemberQrSvg(memberId: string): Promise<string> {
  const payload = (memberId || '').trim();
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 2,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}
