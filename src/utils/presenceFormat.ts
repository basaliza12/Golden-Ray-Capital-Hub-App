export function formatLastSeenOnline(
  lastSeenAt?: string,
  isOnline?: boolean,
  referenceNowMs: number = Date.now()
): string {
  if (isOnline) {
    if (lastSeenAt) {
      const parsed = new Date(lastSeenAt);
      if (!Number.isNaN(parsed.getTime())) {
        const timeStr = parsed.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        return `Active now · ${timeStr}`;
      }
    }
    return 'Online now';
  }

  if (!lastSeenAt) {
    return 'No recent session';
  }

  const parsed = new Date(lastSeenAt);
  if (Number.isNaN(parsed.getTime())) {
    return 'No recent session';
  }

  const nowDate = new Date(referenceNowMs);
  const diffMs = Math.max(0, referenceNowMs - parsed.getTime());
  const diffMins = Math.floor(diffMs / 60000);
  const timeStr = parsed.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (diffMins < 1) {
    return `Last seen just now · ${timeStr}`;
  }
  if (diffMins < 60) {
    return `Last seen ${diffMins}m ago · ${timeStr}`;
  }

  const isSameDay =
    parsed.getFullYear() === nowDate.getFullYear() &&
    parsed.getMonth() === nowDate.getMonth() &&
    parsed.getDate() === nowDate.getDate();

  if (isSameDay) {
    return `Last seen Today · ${timeStr}`;
  }

  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  const isYesterday =
    parsed.getFullYear() === yesterday.getFullYear() &&
    parsed.getMonth() === yesterday.getMonth() &&
    parsed.getDate() === yesterday.getDate();

  if (isYesterday) {
    return `Last seen Yesterday · ${timeStr}`;
  }

  const dateStr = parsed.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
  return `Last seen ${dateStr} · ${timeStr}`;
}
