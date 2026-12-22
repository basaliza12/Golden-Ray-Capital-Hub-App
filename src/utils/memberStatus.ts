import type { AuthStatusBlockDetails, Member } from '../types.ts';

export function toLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toLocalDateInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatStatusDateHuman(raw?: string): string {
  if (!raw || !raw.trim()) return toLocalDateInputValue();
  const trimmed = raw.trim();
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const dt = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return trimmed;
}

export function formatStatusDateTimeHuman(raw?: string): string {
  if (!raw || !raw.trim()) {
    return formatStatusDateTimeHuman(new Date().toISOString());
  }
  const trimmed = raw.trim();
  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (localMatch && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const dt = new Date(
      Number(localMatch[1]),
      Number(localMatch[2]) - 1,
      Number(localMatch[3]),
      Number(localMatch[4]),
      Number(localMatch[5])
    );
    if (!Number.isNaN(dt.getTime())) {
      const d = dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const t = dt.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return `${d} at ${t}`;
    }
  }
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return `${formatStatusDateHuman(trimmed)} at 12:00 am`;
  }
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    const d = dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const t = dt.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${d} at ${t}`;
  }
  return trimmed;
}

export function parseStatusDateTimeMs(raw?: string): number | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const dt = new Date(
      Number(localMatch[1]),
      Number(localMatch[2]) - 1,
      Number(localMatch[3]),
      Number(localMatch[4]),
      Number(localMatch[5]),
      Number(localMatch[6] || '0')
    );
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const dt = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 23, 59, 59);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

export function evaluateMemberLoginStatus(
  member: Member,
  nowMs = Date.now()
):
  | { allowed: true; autoRestored?: boolean }
  | { allowed: false; error: string; details: AuthStatusBlockDetails } {
  if (member.id === 'SYSADMIN' || member.role === 'System Admin') {
    return { allowed: true };
  }

  if (member.status === 'Active') {
    return { allowed: true };
  }

  if (member.status === 'Suspended') {
    const untilMs = parseStatusDateTimeMs(member.suspendedUntil);
    if (untilMs !== null && nowMs >= untilMs) {
      return { allowed: true, autoRestored: true };
    }
    const suspendedAtRaw = member.suspendedAt || member.joinedDate || new Date(nowMs).toISOString();
    const suspendedAtLabel = formatStatusDateTimeHuman(suspendedAtRaw);
    const suspendedUntilLabel = member.suspendedUntil
      ? formatStatusDateTimeHuman(member.suspendedUntil)
      : undefined;
    const reasonText = member.suspensionReason?.trim();

    const periodClause = suspendedUntilLabel
      ? `Suspended on ${suspendedAtLabel} until ${suspendedUntilLabel}`
      : `Suspended on ${suspendedAtLabel} (indefinite suspension period)`;

    const error = `Account Suspended: Login is blocked during your suspension period (${periodClause}).${
      reasonText ? ` Reason: ${reasonText}.` : ''
    } Only Active members can sign in.`;

    return {
      allowed: false,
      error,
      details: {
        code: 'ACCOUNT_SUSPENDED',
        status: 'Suspended',
        memberId: member.id,
        memberName: member.name,
        suspendedAt: suspendedAtLabel,
        suspendedUntil: suspendedUntilLabel,
        reason: reasonText,
      },
    };
  }

  if (member.status === 'Blacklisted') {
    const effectiveRaw = member.blacklistedAt || member.joinedDate || toLocalDateInputValue(new Date(nowMs));
    const effectiveDateLabel = formatStatusDateHuman(effectiveRaw);
    const reasonText = member.blacklistReason?.trim();
    const error = `Account Blacklisted: Login is permanently blocked effective ${effectiveDateLabel}.${
      reasonText ? ` Reason: ${reasonText}.` : ''
    } Blacklisted members cannot sign in to the SACCO portal.`;

    return {
      allowed: false,
      error,
      details: {
        code: 'ACCOUNT_BLACKLISTED',
        status: 'Blacklisted',
        memberId: member.id,
        memberName: member.name,
        blacklistedAt: effectiveDateLabel,
        reason: reasonText,
      },
    };
  }

  const error =
    'Account Pending Approval: Your membership status is currently Pending. Only Active members can log in. Please complete activation or contact the Management Committee.';

  return {
    allowed: false,
    error,
    details: {
      code: 'ACCOUNT_PENDING',
      status: 'Pending',
      memberId: member.id,
      memberName: member.name,
    },
  };
}
