import { Meeting } from '../types';

export interface MeetingReminderScanResult {
  scannedCount: number;
  triggeredCount: number;
  triggeredMeetingIds: string[];
  portalData?: unknown;
  error?: string;
}

/**
 * Parses a meeting date ('YYYY-MM-DD') and optional local time ('HH:mm') into a Date object.
 */
export function parseMeetingScheduledDate(dateStr: string, timeStr = '14:00'): Date | null {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return null;
  }
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const [hh, mm] = /^\d{2}:\d{2}$/.test((timeStr || '').trim())
    ? timeStr.trim().split(':').map(Number)
    : [14, 0];
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

/**
 * Scans scheduled meetings and returns those whose start time falls within the next 24 hours
 * and have automated committee notifications armed (not yet sent).
 */
export function scanUpcomingMeetingsWithin24Hours(
  meetings: Meeting[],
  referenceTimeMs = Date.now()
): Meeting[] {
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return meetings.filter((m) => {
    if (m.committeeReminderEnabled === false || m.reminder24hSentAt) {
      return false;
    }
    const scheduledAt = parseMeetingScheduledDate(m.date, m.time || '14:00');
    if (!scheduledAt) return false;
    const msUntil = scheduledAt.getTime() - referenceTimeMs;
    return msUntil > 0 && msUntil <= twentyFourHoursMs;
  });
}

/**
 * Service layer action invoked from MeetingsTab to scan upcoming meetings within 24 hours
 * on the backend and trigger automated notifications & email alerts to all committee members.
 */
export async function trigger24HourCommitteeAlertScan(
  authToken: string
): Promise<MeetingReminderScanResult> {
  if (!authToken) {
    return {
      scannedCount: 0,
      triggeredCount: 0,
      triggeredMeetingIds: [],
      error: 'Authentication required to run committee meeting alert scan.',
    };
  }

  try {
    const res = await fetch('/api/meetings/scan-24h-reminders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        scannedCount: 0,
        triggeredCount: 0,
        triggeredMeetingIds: [],
        error: data.error || `Scan request failed (${res.status}).`,
      };
    }
    return {
      scannedCount: Number(data.scannedCount) || 0,
      triggeredCount: Number(data.triggeredCount) || 0,
      triggeredMeetingIds: Array.isArray(data.triggeredMeetingIds) ? data.triggeredMeetingIds : [],
      portalData: data.portalData,
    };
  } catch {
    return {
      scannedCount: 0,
      triggeredCount: 0,
      triggeredMeetingIds: [],
      error: 'Network error communicating with meeting reminder service.',
    };
  }
}
