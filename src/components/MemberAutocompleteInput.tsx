import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DirectoryMemberEntry, Member } from '../types';
import { User, Check, Search, X, Shield, Award } from 'lucide-react';

export interface MemberAutocompleteInputProps {
  members: (Member | DirectoryMemberEntry)[];
  valueName: string;
  valueId?: string;
  onSelectMember: (member: Member | DirectoryMemberEntry) => void;
  onChangeName?: (name: string) => void;
  onChangeId?: (id: string) => void;
  onClear?: () => void;
  nameLabel?: string;
  label?: string;
  idLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  showIdField?: boolean;
  showIdInput?: boolean;
  excludeMemberIds?: string[];
  filterActiveOnly?: boolean;
  filterStatus?: string;
  className?: string;
  helperText?: string;
}

export const MemberAutocompleteInput: React.FC<MemberAutocompleteInputProps> = ({
  members,
  valueName,
  valueId = '',
  onSelectMember,
  onChangeName,
  onChangeId,
  onClear,
  nameLabel,
  label,
  idLabel = 'Member ID',
  placeholder = 'Type member name to search SACCO roster...',
  required = false,
  disabled = false,
  showIdField,
  showIdInput,
  excludeMemberIds = [],
  filterActiveOnly = true,
  filterStatus,
  className = '',
  helperText,
}) => {
  const resolvedNameLabel = label ?? nameLabel ?? 'Member Full Name';
  const resolvedShowIdField = showIdInput ?? showIdField ?? true;
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(valueName);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(valueName);
  }, [valueName]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const candidatesList = useMemo(() => {
    const cleanExclude = new Set(excludeMemberIds.map((id) => id.toUpperCase()));
    return members.filter((m) => {
      if (cleanExclude.has(m.id.toUpperCase())) return false;
      if ('status' in m) {
        if (filterStatus) {
          if (filterStatus !== 'All' && m.status !== filterStatus) return false;
        } else if (filterActiveOnly && m.status !== 'Active') {
          return false;
        }
      }
      return true;
    });
  }, [members, excludeMemberIds, filterActiveOnly, filterStatus]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return candidatesList.slice(0, 10);
    }
    return candidatesList
      .filter((m) => {
        const nameMatch = m.name.toLowerCase().includes(q);
        const idMatch = m.id.toLowerCase().includes(q);
        const phoneMatch = 'phone' in m && m.phone ? m.phone.toLowerCase().includes(q) : false;
        const roleMatch = 'role' in m && m.role ? m.role.toLowerCase().includes(q) : false;
        const admissionMatch = 'admissionNo' in m && m.admissionNo ? m.admissionNo.toLowerCase().includes(q) : false;
        return nameMatch || idMatch || phoneMatch || roleMatch || admissionMatch;
      })
      .slice(0, 10);
  }, [candidatesList, query]);

  const handlePick = (mem: Member | DirectoryMemberEntry) => {
    setQuery(mem.name);
    setIsOpen(false);
    onSelectMember(mem);
  };

  const handleNameChange = (val: string) => {
    setQuery(val);
    setIsOpen(true);
    if (onChangeName) {
      onChangeName(val);
    }
  };

  const handleClear = () => {
    setQuery('');
    setIsOpen(false);
    if (onClear) {
      onClear();
    } else {
      if (onChangeName) onChangeName('');
      if (onChangeId) onChangeId('');
    }
  };

  return (
    <div ref={containerRef} className={`space-y-2 ${className}`}>
      <div className={resolvedShowIdField ? 'grid grid-cols-1 sm:grid-cols-3 gap-3' : 'w-full'}>
        {/* Name input with Auto-suggestion popup */}
        <div className={`relative ${resolvedShowIdField ? 'sm:col-span-2' : 'w-full'}`}>
          {resolvedNameLabel && (
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {resolvedNameLabel} {required && <span className="text-amber-500">*</span>}
            </label>
          )}

          <div className="relative">
            <input
              type="text"
              required={required}
              disabled={disabled}
              value={query}
              onChange={(e) => handleNameChange(e.target.value)}
              onFocus={() => setIsOpen(true)}
              placeholder={placeholder}
              className="w-full pl-8 pr-8 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 transition"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            {query && (
              <button
                type="button"
                onClick={handleClear}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white p-0.5 rounded"
                title="Clear input"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Autocomplete suggestion dropdown */}
          {isOpen && (
            <div className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
              <div className="p-2 bg-slate-50 dark:bg-slate-800/60 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Select Member (Auto-Inputs ID)</span>
                <span>{filtered.length} matching</span>
              </div>
              {filtered.length === 0 ? (
                <div className="p-3 text-xs text-slate-400 text-center italic">
                  No matching SACCO members found
                </div>
              ) : (
                filtered.map((m) => {
                  const isSelected = valueId && m.id.toUpperCase() === valueId.toUpperCase();
                  const roleName = 'role' in m && m.role ? m.role : 'Member';
                  const tierName = 'tier' in m && m.tier ? m.tier : undefined;

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handlePick(m)}
                      className={`w-full text-left p-2.5 flex items-center justify-between hover:bg-amber-500/10 transition text-xs ${
                        isSelected ? 'bg-amber-500/15' : ''
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 truncate">
                        <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-500 flex items-center justify-center font-bold text-xs flex-shrink-0">
                          {m.name.charAt(0)}
                        </div>
                        <div className="truncate">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {m.name}
                          </p>
                          <div className="flex items-center space-x-1.5 text-[10px] text-slate-400 mt-0.5 font-mono">
                            <span className="text-amber-500 font-bold">{m.id}</span>
                            <span>•</span>
                            <span className="text-slate-500 dark:text-slate-300">{roleName}</span>
                            {tierName && (
                              <>
                                <span>•</span>
                                <span className="text-emerald-500 font-bold">{tierName}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1 ml-2 flex-shrink-0">
                        {isSelected && <Check className="w-4 h-4 text-emerald-500" />}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                          Select
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Auto-populated Member ID input */}
        {resolvedShowIdField && (
          <div>
            {idLabel && (
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {idLabel} <span className="text-[10px] font-normal text-amber-500">(Auto-Filled)</span>
              </label>
            )}
            <input
              type="text"
              readOnly
              value={valueId}
              placeholder="e.g. GRCH-001"
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs font-bold text-amber-500 dark:text-amber-400 cursor-default shadow-inner"
            />
          </div>
        )}
      </div>

      {helperText && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">{helperText}</p>
      )}
    </div>
  );
};
