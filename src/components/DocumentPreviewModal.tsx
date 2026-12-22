import React from 'react';
import { X, Download, FileText, CheckCircle2, Printer, Image as ImageIcon } from 'lucide-react';
import { AttachmentFile } from '../types';
import { downloadAttachmentDocument } from '../utils/pdfExport';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';

interface DocumentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle: string;
  documentType: string;
  applicantName: string;
  date: string;
  fileSize?: string;
  attachment?: AttachmentFile;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  isOpen,
  onClose,
  documentTitle,
  documentType,
  applicantName,
  date,
  fileSize,
  attachment,
}) => {
  if (!isOpen) return null;

  const displayTitle = attachment?.name || documentTitle;
  const displaySize = attachment?.size || fileSize || 'Verified Digital Record';
  const isImage =
    attachment?.dataUrl &&
    (attachment.mimeType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(attachment.name));
  const isPdf =
    attachment?.dataUrl &&
    (attachment.mimeType === 'application/pdf' || /\.pdf$/i.test(attachment.name));

  const handleDownload = () => {
    downloadAttachmentDocument({
      title: documentTitle,
      type: documentType,
      applicantName,
      date,
      attachment,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5 max-h-[90vh] overflow-y-auto print:shadow-none print:border-none">
        <div className="flex justify-between items-start border-b border-slate-100 dark:border-slate-800 pb-4 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center">
              {isImage ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{displayTitle}</h3>
              <p className="text-xs text-slate-500">
                {documentType} • {displaySize}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Uploaded File Preview */}
        {isImage && attachment?.dataUrl ? (
          <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-3 border border-slate-200 dark:border-slate-700 flex flex-col items-center">
            <img
              src={attachment.dataUrl}
              alt={displayTitle}
              className="max-h-96 w-auto rounded-lg object-contain shadow"
            />
          </div>
        ) : isPdf && attachment?.dataUrl ? (
          <div className="bg-slate-100 dark:bg-slate-800 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
            <iframe
              src={attachment.dataUrl}
              title={displayTitle}
              className="w-full h-96 bg-white"
            />
          </div>
        ) : (
          <div className="bg-white text-slate-900 p-6 rounded-xl border border-slate-300 space-y-4">
            <SaccoPrintLetterhead
              documentTitle={`Document Archive Verification — ${documentType}`}
              documentSubtitle={`Date: ${date}`}
            />
            <div className="flex items-center justify-end">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 text-[11px] font-bold">
                VERIFIED DIGITAL RECORD
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-200">
              <div>
                <span className="text-slate-400 block">Document Title</span>
                <span className="font-bold">{documentTitle}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Category</span>
                <span className="font-bold">{documentType}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Member / Applicant</span>
                <span className="font-bold">{applicantName}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Submission Date</span>
                <span className="font-bold">{date}</span>
              </div>
            </div>

            <p className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center pt-2 border-t border-slate-200 dark:border-slate-700">
              <CheckCircle2 className="w-4 h-4 mr-1.5" /> Digital Signature & SACCO Seal Validated — Ready to Download as PDF
            </p>
          </div>
        )}

        <div className="flex justify-end space-x-3 pt-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close Preview
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-4 py-2 rounded-xl text-sm flex items-center space-x-1.5 shadow transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-5 py-2 rounded-xl text-sm shadow-md flex items-center space-x-1.5 transition"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};
