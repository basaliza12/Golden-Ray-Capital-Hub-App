import React, { useEffect, useRef, useState } from 'react';

export function parseFormattedNumber(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const clean = String(raw ?? '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!clean || clean === '-' || clean === '.' || clean === '-.') {
    return 0;
  }
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatNumberWithCommas(
  value: number | string | null | undefined,
  allowDecimals = false
): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const rawStr = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : String(value);
  const clean = rawStr.replace(/,/g, '').trim();
  if (!clean) return '';

  const isNegative = clean.startsWith('-');
  const unsigned = isNegative ? clean.slice(1) : clean;

  if (allowDecimals && unsigned.includes('.')) {
    const dotIdx = unsigned.indexOf('.');
    const intDigits = unsigned.slice(0, dotIdx).replace(/[^\d]/g, '');
    const decDigits = unsigned.slice(dotIdx + 1).replace(/[^\d]/g, '');
    const formattedInt = intDigits
      ? intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      : '0';
    return `${isNegative ? '-' : ''}${formattedInt}.${decDigits}`;
  }

  const intDigits = unsigned.replace(/[^\d]/g, '');
  if (!intDigits) {
    return isNegative ? '-' : '';
  }
  const formattedInt = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${isNegative ? '-' : ''}${formattedInt}`;
}

export interface FormattedNumberInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'defaultValue'
  > {
  value: number | string;
  onValueChange?: (numericValue: number, cleanString: string) => void;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  allowDecimals?: boolean;
  allowNegative?: boolean;
}

export const FormattedNumberInput: React.FC<FormattedNumberInputProps> = ({
  value,
  onValueChange,
  onChange,
  onFocus,
  onBlur,
  allowDecimals = false,
  allowNegative = false,
  min,
  inputMode,
  step: _step,
  max: _max,
  ...rest
}) => {
  const canBeNegative = allowNegative || (min !== undefined && Number(min) < 0);
  const [draftText, setDraftText] = useState<string>(() =>
    formatNumberWithCommas(value, allowDecimals)
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isFocusedRef = useRef(false);
  const manualCommaRef = useRef(false);

  useEffect(() => {
    if (isFocusedRef.current) return;
    setDraftText(formatNumberWithCommas(value, allowDecimals));
  }, [value, allowDecimals]);

  const emitChange = (
    originalEvent: React.ChangeEvent<HTMLInputElement>,
    numericValue: number,
    cleanString: string
  ) => {
    onValueChange?.(numericValue, cleanString);
    if (onChange) {
      const targetProxy = {
        ...originalEvent.target,
        value: cleanString,
        name: originalEvent.target.name,
        id: originalEvent.target.id,
      };
      const syntheticEvent = {
        ...originalEvent,
        target: targetProxy,
        currentTarget: targetProxy,
      } as React.ChangeEvent<HTMLInputElement>;
      onChange(syntheticEvent);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    manualCommaRef.current = false;
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    manualCommaRef.current = false;
    setDraftText(formatNumberWithCommas(value, allowDecimals));
    onBlur?.(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caretPos = e.target.selectionStart ?? raw.length;
    const nativeEvt = e.nativeEvent as InputEvent | undefined;
    if (nativeEvt && typeof nativeEvt.data === 'string' && nativeEvt.data.includes(',')) {
      manualCommaRef.current = true;
    }

    if (raw === '') {
      manualCommaRef.current = false;
      setDraftText('');
      emitChange(e, 0, '');
      return;
    }

    // Sanitize allowed characters (digits, commas, optional decimal point, optional leading minus)
    let sanitized = '';
    let seenDot = false;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch >= '0' && ch <= '9') {
        sanitized += ch;
      } else if (ch === ',') {
        sanitized += ch;
      } else if (allowDecimals && ch === '.' && !seenDot) {
        seenDot = true;
        sanitized += ch;
      } else if (canBeNegative && ch === '-' && sanitized.length === 0) {
        sanitized += ch;
      }
    }

    const clean = sanitized.replace(/,/g, '');
    const numericValue = parseFormattedNumber(clean);

    if (manualCommaRef.current && sanitized.includes(',')) {
      setDraftText(sanitized);
      emitChange(e, numericValue, clean);
      return;
    }

    manualCommaRef.current = false;
    const formatted = formatNumberWithCommas(clean, allowDecimals);

    // Count significant (non-comma) characters before the cursor to preserve caret position
    const rawBeforeCaret = raw.slice(0, caretPos);
    const sigCountBeforeCaret = rawBeforeCaret.replace(/,/g, '').length;

    setDraftText(formatted);
    emitChange(e, numericValue, clean);

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        const el = inputRef.current;
        if (!el || document.activeElement !== el) return;
        let seenSig = 0;
        let nextCaret = formatted.length;
        for (let i = 0; i < formatted.length; i++) {
          if (seenSig >= sigCountBeforeCaret) {
            nextCaret = i;
            break;
          }
          if (formatted[i] !== ',') {
            seenSig++;
          }
          if (seenSig >= sigCountBeforeCaret) {
            nextCaret = i + 1;
            break;
          }
        }
        try {
          el.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // ignore selection errors on unsupported elements
        }
      });
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={inputMode || (allowDecimals ? 'decimal' : 'numeric')}
      value={draftText}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      {...rest}
    />
  );
};
