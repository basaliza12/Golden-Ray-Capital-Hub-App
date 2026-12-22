import React from 'react';
import { MapPin, Phone, Mail, Globe } from 'lucide-react';
import { SaccoContactInfo } from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';

interface SaccoPrintLetterheadProps {
  documentTitle: string;
  documentSubtitle?: string;
  rightSlot?: React.ReactNode;
  contactInfo?: Partial<SaccoContactInfo>;
}

export const SaccoPrintLetterhead: React.FC<SaccoPrintLetterheadProps> = ({
  documentTitle,
  documentSubtitle,
  rightSlot,
  contactInfo,
}) => {
  const brand = resolveSaccoBrand(contactInfo);
  return (
    <div className="border-b-2 border-slate-900 pb-5 mb-6 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-16 h-16 rounded-2xl bg-slate-950 border-2 border-amber-500 p-1 flex items-center justify-center shadow-md flex-shrink-0">
            <img
              src="/icon.svg"
              alt={`${brand.displayTitle} Logo`}
              className="w-full h-full object-contain rounded-xl"
            />
          </div>

          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 leading-none">
              {brand.name}
            </h1>
            <p className="text-xs font-serif font-bold italic text-amber-700 tracking-wide">
              Motto: &ldquo;{brand.motto}&rdquo;
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-600 font-medium">
              <span className="inline-flex items-center space-x-1">
                <MapPin className="w-3 h-3 text-amber-600" />
                <span>{brand.location}</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <Phone className="w-3 h-3 text-amber-600" />
                <span>{brand.phone}</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <Mail className="w-3 h-3 text-amber-600" />
                <span>{brand.email}</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <Globe className="w-3 h-3 text-amber-600" />
                <span>{brand.website}</span>
              </span>
            </div>
          </div>
        </div>

        {rightSlot && <div className="flex-shrink-0">{rightSlot}</div>}
      </div>

      <div className="bg-slate-900 text-white px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 border border-amber-500/35">
        <span className="font-black uppercase tracking-wider text-xs sm:text-sm">
          {documentTitle}
        </span>
        {documentSubtitle && (
          <span className="text-[11px] text-amber-300 font-semibold">
            {documentSubtitle}
          </span>
        )}
      </div>
    </div>
  );
};
