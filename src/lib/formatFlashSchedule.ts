import i18n from '@/lib/i18n';

export function formatNumericDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

export function formatScheduledDayLabel(targetDate: Date, now: Date = new Date()): string {
  const targetDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetDay.getTime() - today.getTime()) / 86400000);

  if (diffDays === 0) return i18n.t('flash.today');
  if (diffDays === 1) return i18n.t('flash.tomorrow');
  return formatNumericDate(targetDay);
}

export function formatScheduledTimeLabel(targetDate: Date): string {
  const hh = targetDate.getHours();
  const mm = targetDate.getMinutes();
  if (mm === 0) return `${hh}h00`;
  return `${hh}h${String(mm).padStart(2, '0')}`;
}

export function formatDynamicFlashTime(
  scheduledAt: string | null | undefined,
  fallbackTime: string | null | undefined,
  now: Date = new Date(),
): string {
  if (!scheduledAt) return fallbackTime ?? '';
  const target = new Date(scheduledAt);
  if (Number.isNaN(target.getTime())) return fallbackTime ?? '';
  return `${formatScheduledDayLabel(target, now)} ${formatScheduledTimeLabel(target)}`;
}

export function formatDynamicFlashMessage(params: {
  gameType: string;
  scheduledAt: string | null | undefined;
  playersNeeded?: number | null;
  fallbackMessage?: string | null;
  now?: Date;
}): string {
  const { gameType, scheduledAt, playersNeeded, fallbackMessage, now = new Date() } = params;
  if (!scheduledAt) return fallbackMessage ?? '';
  const target = new Date(scheduledAt);
  if (Number.isNaN(target.getTime())) return fallbackMessage ?? '';

  const when = `${formatScheduledDayLabel(target, now)} ${formatScheduledTimeLabel(target)}`;
  const count = playersNeeded ?? 2;

  if (gameType === '1v1') {
    return `1 vs 1 ${when}`;
  }
  if (gameType === 'chouette') {
    return `Chouette ${count} joueurs ${when}`;
  }
  return `Tournoi ${count} joueurs ${when}`;
}
