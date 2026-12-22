import React, { useEffect, useMemo, useState } from 'react';
import { Member } from '../types';
import { Printer, X, CreditCard, Download, ImageDown, ShieldCheck } from 'lucide-react';
import { downloadCr80IdCardPdf } from '../utils/pdfExport';
import { buildMemberStatusBarcodeValue, generateCode39Bars } from '../utils/barcode';
import { generateMemberQrDataUrl } from '../utils/qrCode';

interface Cr80IdCardModalProps {
  member: Member;
  isOpen: boolean;
  onClose: () => void;
}

export const Cr80IdCardModal: React.FC<Cr80IdCardModalProps> = ({ member, isOpen, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const barcodeData = useMemo(() => {
    const val = buildMemberStatusBarcodeValue(member.id, member.status);
    return generateCode39Bars(val);
  }, [member.id, member.status]);

  useEffect(() => {
    let active = true;
    if (!isOpen) return;
    generateMemberQrDataUrl(member.id, 240)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, member.id]);

  if (!isOpen) return null;

  const statusBadgeStyle =
    member.status === 'Active'
      ? 'bg-emerald-500 text-slate-950'
      : member.status === 'Suspended'
        ? 'bg-amber-400 text-slate-950'
        : member.status === 'Pending'
          ? 'bg-slate-300 text-slate-950'
          : 'bg-rose-500 text-white';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    void downloadCr80IdCardPdf({
      name: member.name,
      memberId: member.id,
      admissionNo: member.admissionNo || 'M0001',
      tier: member.tier,
      role: member.role,
      status: member.status,
      joinedDate: member.joinedDate,
      photoDataUrl: member.avatarUrl,
      digitalSignature: member.digitalSignature || member.name,
      digitalSignatureHash: member.digitalSignatureHash,
    });
  };

  const handleDownloadPng = async () => {
    const width = 1012;
    const height = 638;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.55, '#1e293b');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Outer border
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    // Logo emblem with radiating gold crest
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(42, 40, 74, 74);
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2;
    ctx.strokeRect(46, 44, 66, 66);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('GR', 53, 89);

    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText('GOLDEN RAY CAPITAL HUB SACCO', 134, 70);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'italic 17px serif';
    ctx.fillText('Motto: "Unity, Savings & Success"', 134, 96);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('Najjera, Kampala, Uganda  ·  +256 700 123456', 134, 118);

    // Status strip
    ctx.fillStyle =
      member.status === 'Active'
        ? '#10b981'
        : member.status === 'Suspended'
          ? '#fbbf24'
          : '#f43f5e';
    ctx.fillRect(width - 285, 44, 240, 44);
    ctx.fillStyle = member.status === 'Blacklisted' ? '#ffffff' : '#0f172a';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`${member.status.toUpperCase()} · ${member.tier}`, width - 270, 73);

    // Photo frame
    ctx.fillStyle = '#334155';
    ctx.fillRect(44, 148, 165, 200);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.strokeRect(44, 148, 165, 200);

    if (member.avatarUrl && member.avatarUrl.startsWith('data:image/')) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 44, 148, 165, 200);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = member.avatarUrl!;
      });
    } else {
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(member.name.charAt(0).toUpperCase(), 105, 265);
    }

    // Member Info
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(member.name, 232, 194, 510);

    ctx.fillStyle = '#fcd34d';
    ctx.font = 'bold 23px monospace';
    ctx.fillText(`ID: ${member.id}`, 232, 238);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '20px monospace';
    ctx.fillText(`Role: ${member.role}`, 232, 276);
    ctx.fillText(`Adm: ${member.admissionNo || 'M0001'} · Joined: ${member.joinedDate}`, 232, 312);

    // High-contrast QR Code box on right
    const qrSrc = qrDataUrl || (await generateMemberQrDataUrl(member.id, 240));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(width - 236, 130, 194, 224);
    await new Promise<void>((resolve) => {
      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.drawImage(qrImg, width - 226, 140, 174, 174);
        resolve();
      };
      qrImg.onerror = () => resolve();
      qrImg.src = qrSrc;
    });
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SCAN QR ID', width - 139, 340);
    ctx.textAlign = 'left';

    // Signature
    ctx.fillStyle = '#fde68a';
    ctx.font = 'italic 24px serif';
    ctx.fillText(member.digitalSignature || member.name, 46, 395);
    ctx.fillStyle = '#34d399';
    ctx.font = '16px monospace';
    ctx.fillText(
      `SIG: ${member.digitalSignatureHash || `SIG-${member.id.replace(/[^A-Z0-9]/gi, '')}`}`,
      width - 390,
      395
    );

    // White Scannable Status Barcode box
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(42, 422, width - 84, 144);
    const areaW = width - 164;
    const scale = areaW / barcodeData.totalUnits;
    ctx.fillStyle = '#0f172a';
    for (const b of barcodeData.bars) {
      ctx.fillRect(82 + b.x * scale, 438, Math.max(1, b.width * scale), 86);
    }
    ctx.font = 'bold 19px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`*${barcodeData.encodedText}*`, width / 2, 552);

    // Bottom SACCO contact strip
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Najjera, Kampala  |  Tel: +256 700 123456 / +256 772 987654  |  goldenray.capitalhub@gmail.com  |  www.goldenraycapitalhub.com',
      width / 2,
      604
    );
    ctx.textAlign = 'left';

    const link = document.createElement('a');
    link.download = `GRCH_Digital_ID_${member.id}_${member.name.replace(/\s+/g, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex justify-between items-center print:hidden">
          <div className="flex items-center space-x-2">
            <CreditCard className="w-5 h-5 text-amber-500" />
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Member Digital ID Card Generator
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Printable High-Contrast QR Code ({member.id}) &amp; Scannable Status Barcode
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
            aria-label="Close Digital ID Card Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CR80 Card Layout with Photo, Name, Member ID, High-Contrast QR Code & Status Barcode */}
        <div className="w-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white rounded-xl p-5 shadow-2xl border-2 border-amber-500/60 flex flex-col justify-between gap-3 relative overflow-hidden mx-auto">
          <div className="flex justify-between items-start gap-2 z-10">
            <div className="flex items-center space-x-2.5">
              <img
                src="/icon.svg"
                alt="Golden Ray Capital Hub SACCO Logo"
                className="w-9 h-9 rounded-lg border border-amber-400/50 bg-slate-900 flex-shrink-0 object-contain"
              />
              <div>
                <h5 className="text-xs font-black tracking-wider text-amber-200 leading-tight">
                  GOLDEN RAY CAPITAL HUB SACCO
                </h5>
                <p className="text-[10px] text-amber-400/90 font-serif italic">
                  Unity, Savings &amp; Success · Najjera, Kampala
                </p>
              </div>
            </div>
            <div className={`text-[10px] font-black px-2.5 py-1 rounded uppercase tracking-wide ${statusBadgeStyle}`}>
              {member.status} · {member.tier}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 z-10 pt-1">
            <div className="flex items-center space-x-3.5 min-w-0">
              {member.avatarUrl ? (
                <img
                  src={member.avatarUrl}
                  alt={member.name}
                  className="w-16 h-20 rounded-lg border-2 border-amber-500/50 object-cover flex-shrink-0 bg-slate-800"
                />
              ) : (
                <div className="w-16 h-20 bg-slate-700 rounded-lg border-2 border-amber-500/50 flex flex-col items-center justify-center text-amber-300 flex-shrink-0">
                  <span className="text-xl font-black">{member.name.charAt(0).toUpperCase()}</span>
                  <span className="text-[8px] text-slate-300 font-mono">NO PHOTO</span>
                </div>
              )}
              <div className="space-y-1 min-w-0">
                <h4 className="text-base font-extrabold text-white leading-tight truncate">
                  {member.name}
                </h4>
                <p className="text-xs text-amber-300 font-mono font-bold tabular-nums">
                  Member ID: {member.id}
                </p>
                <p className="text-[11px] text-slate-300 font-mono truncate">
                  {member.role} · Adm: {member.admissionNo || 'M0001'}
                </p>
                <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                  Joined {member.joinedDate || '2026-01-01'} · Najjera, Kampala
                </p>
              </div>
            </div>

            {/* High-Contrast Printable QR Code Encoding Member ID */}
            <div className="bg-white p-1.5 rounded-lg border-2 border-white shadow-md flex flex-col items-center flex-shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code for Member ID ${member.id}`}
                  className="w-16 h-16 block"
                />
              ) : (
                <div className="w-16 h-16 bg-slate-200 flex items-center justify-center text-[9px] text-black font-mono">
                  QR...
                </div>
              )}
              <span className="text-[8px] font-mono font-black text-black tracking-tight mt-0.5 leading-none">
                {member.id}
              </span>
            </div>
          </div>

          <div className="flex justify-between items-center z-10 pt-1 border-t border-slate-700/60">
            <div>
              <p className="text-xs font-serif italic text-amber-200 leading-none">
                {member.digitalSignature || member.name}
              </p>
              <p className="text-[9px] font-mono text-emerald-400 mt-0.5">
                {member.digitalSignatureHash || `SIG-${member.id.replace(/[^A-Z0-9]/gi, '')}`}
              </p>
            </div>
            <div className="inline-flex items-center space-x-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verified Member</span>
            </div>
          </div>

          {/* Scannable Code-39 Status Barcode Strip */}
          <div className="bg-white rounded-lg px-3 py-2 text-center shadow-inner z-10">
            <svg
              viewBox={`0 0 ${barcodeData.totalUnits} 38`}
              className="w-full h-11"
              preserveAspectRatio="none"
              role="img"
              aria-label={`Status barcode for ${member.id} (${member.status})`}
            >
              {barcodeData.bars.map((bar, idx) => (
                <rect
                  key={idx}
                  x={bar.x}
                  y={0}
                  width={bar.width}
                  height={38}
                  fill="#0f172a"
                />
              ))}
            </svg>
            <p className="text-[10px] font-mono font-bold tracking-[0.22em] text-slate-900 mt-1">
              *{barcodeData.encodedText}*
            </p>
          </div>

          <div className="flex flex-wrap justify-between items-center text-[8.5px] text-slate-400 z-10 pt-1 border-t border-slate-700/60 gap-1">
            <span>Najjera, Kampala, Uganda</span>
            <span>+256 700 123456 · goldenray.capitalhub@gmail.com</span>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
          >
            <ImageDown className="w-4 h-4" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
          >
            <Download className="w-4 h-4" />
            <span>CR80 PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print Card</span>
          </button>
        </div>
      </div>
    </div>
  );
};
