import { useState, useCallback, useEffect } from 'react';
import { ArrowLeft, RefreshCw, Users, Zap, Target, TrendingUp, Loader2, AlertCircle, Swords, Calendar, CalendarDays, Dices, Trophy, RotateCcw, AlertTriangle, UsersRound, Crown, CheckCircle, Clock, XCircle, Handshake } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useTranslation } from 'react-i18next';

interface DayBucket { date: string; count: number }
interface WeekBucket { week: string; count: number }

interface Stats1v1 {
  total: number;
  accepted: number;
  pending: number;
  declined: number;
  from_flash: number;
  conversion_rate: number;
  by_day: DayBucket[];
  by_week: WeekBucket[];
}

interface StatsChouette {
  total: number;
  active: number;
  participants: number;
  avg_participants: number;
  by_day: DayBucket[];
  by_week: WeekBucket[];
}

interface StatsClassic {
  total: number;
  accepted: number;
  pending: number;
  declined: number;
  conversion_rate: number;
  by_day: DayBucket[];
  by_week: WeekBucket[];
}

interface StatsTournament {
  total: number;
  drawn: number;
  matches_played: number;
  champions: number;
  participants: number;
  by_day: DayBucket[];
  by_week: WeekBucket[];
}

interface FlashBreakdown {
  '1v1': number;
  chouette: number;
  tournoi: number;
  pct_1v1: number;
  pct_chouette: number;
  pct_tournoi: number;
}

interface AdminStats {
  total_users: number;
  users_by_skill: Record<string, number>;
  flash_alerts_today: number;
  flash_alerts_total: number;
  flash_breakdown: FlashBreakdown;
  stats_1v1: Stats1v1;
  stats_classic: StatsClassic;
  stats_chouette: StatsChouette;
  stats_tournament: StatsTournament;
}

interface AdminDashboardProps {
  onBack: () => void;
}

export function AdminDashboard({ onBack }: AdminDashboardProps) {
  const { t } = useTranslation();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError(false);
    const { data, error: rpcError } = await supabase.rpc('get_admin_stats');
    if (rpcError || !data) {
      setError(true);
      setStats(null);
    } else {
      setStats(data as unknown as AdminStats);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleReset = useCallback(async () => {
    if (!supabase) return;
    setResetting(true);
    setResetError(null);
    const { error: rpcError } = await supabase.rpc('reset_admin_stats');
    if (rpcError) {
      setResetError(rpcError.message);
    } else {
      setShowResetConfirm(false);
      await loadStats();
    }
    setResetting(false);
  }, [loadStats]);

  const skillLabels: Record<string, string> = {
    Beginner: 'Débutant',
    Intermediate: 'Intermédiaire',
    Advanced: 'Avancé',
    Expert: 'Expert',
  };

  const skillColors: Record<string, string> = {
    Beginner: 'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/30',
    Intermediate: 'bg-brand-50 text-brand-600 border-brand-100',
    Advanced: 'bg-accent-yellow/10 text-accent-yellow border-accent-yellow/30',
    Expert: 'bg-accent-pink/10 text-accent-pink border-accent-pink/30',
  };

  const renderBarChart = (buckets: { date?: string; week?: string; count: number }[], emptyKey: string, barColor: string) => {
    if (!buckets || buckets.length === 0) {
      return <p className="text-sm text-surface-400 mt-2">{t(emptyKey)}</p>;
    }
    const maxCount = Math.max(...buckets.map((b) => b.count), 1);
    return (
      <div className="flex items-end gap-1.5 h-32 mt-4">
        {buckets.map((b, i) => {
          const label = b.date ?? b.week ?? '';
          const shortLabel = b.date ? b.date.slice(5) : label;
          const pct = (b.count / maxCount) * 100;
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <span className="text-[10px] font-bold text-surface-500 tabular-nums">{b.count}</span>
              <div className={`w-full rounded-t-md ${barColor} transition-all duration-500 min-h-[4px]`} style={{ height: `${Math.max(pct, 4)}%` }} />
              <span className="text-[9px] text-surface-400 font-medium truncate w-full text-center">{shortLabel}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const renderTrendCharts = (byDay: DayBucket[], byWeek: WeekBucket[], dayKey: string, weekKey: string, dayEmptyKey: string, weekEmptyKey: string, barColor: string) => (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow">
        <div className="flex items-center gap-2">
          <CalendarDays className="text-brand-600" size={18} />
          <h3 className="font-display text-base font-bold text-surface-900">{t(dayKey)}</h3>
        </div>
        {renderBarChart(byDay, dayEmptyKey, barColor)}
      </div>
      <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow">
        <div className="flex items-center gap-2">
          <Calendar className="text-brand-600" size={18} />
          <h3 className="font-display text-base font-bold text-surface-900">{t(weekKey)}</h3>
        </div>
        {renderBarChart(byWeek, weekEmptyKey, barColor)}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#dbeaf4] flex flex-col overflow-y-auto no-scrollbar animate-slide-up">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-[#3a86ad] px-5 pt-12 pb-5">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center active:scale-90 transition-transform"
          >
            <ArrowLeft className="text-white" size={22} />
          </button>
          <div className="flex-1">
            <h1 className="font-display text-2xl font-bold text-white">{t('admin.title')}</h1>
          </div>
          <button
            onClick={loadStats}
            disabled={loading}
            className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
          >
            <RefreshCw className={`text-white ${loading ? 'animate-spin' : ''}`} size={20} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 px-5 py-6">
        {loading && (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="text-brand-600 animate-spin" size={36} />
            <p className="mt-4 text-surface-400 text-sm">{t('admin.loading')}</p>
          </div>
        )}

        {error && !loading && (
          <div className="flex flex-col items-center justify-center py-20 px-6">
            <div className="w-16 h-16 rounded-2xl bg-accent-coral/10 flex items-center justify-center mb-4">
              <AlertCircle className="text-accent-coral" size={32} />
            </div>
            <p className="text-center text-surface-500 text-sm leading-relaxed">{t('admin.error')}</p>
            <button
              onClick={loadStats}
              className="mt-6 px-6 py-3 rounded-2xl bg-brand-600 text-white font-semibold active:scale-95 transition-transform"
            >
              {t('admin.refresh')}
            </button>
          </div>
        )}

        {stats && !loading && !error && (
          <div className="space-y-6">
            {/* Section: Inscrits */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Users size={16} className="text-brand-600" />
                {t('admin.totalUsers')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow">
                <div className="flex items-baseline gap-3 mb-4">
                  <span className="text-4xl font-display font-bold text-surface-900 tabular-nums">
                    {stats.total_users}
                  </span>
                  <span className="text-sm text-surface-400">{t('admin.totalUsers')}</span>
                </div>
                {Object.keys(stats.users_by_skill).length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-surface-100">
                    <p className="text-xs font-semibold text-surface-400 pt-2">{t('admin.usersBySkill')}</p>
                    {(['Beginner', 'Intermediate', 'Advanced', 'Expert'] as const).map((level) => {
                      const count = stats.users_by_skill[level] ?? 0;
                      const maxCount = Math.max(...Object.values(stats.users_by_skill), 1);
                      const pct = (count / maxCount) * 100;
                      return (
                        <div key={level}>
                          <div className="flex items-center justify-between mb-1">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${skillColors[level]}`}>
                              {skillLabels[level]}
                            </span>
                            <span className="text-sm font-bold text-surface-700 tabular-nums">{count}</span>
                          </div>
                          <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-brand-500 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Section: Alertes Flash */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Zap size={16} className="text-accent-flash" />
                {t('admin.sectionFlash')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">
                      {stats.flash_alerts_today}
                    </p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.flashToday')}</p>
                  </div>
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">
                      {stats.flash_alerts_total}
                    </p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.flashTotal')}</p>
                  </div>
                </div>
                {/* Répartition par type de jeu */}
                <div className="pt-3 border-t border-surface-100">
                  <p className="text-xs font-semibold text-surface-400 mb-3">{t('admin.flashBreakdown')}</p>
                  {/* Barre stacked */}
                  {stats.flash_alerts_total > 0 && (
                    <div className="flex h-3 rounded-full overflow-hidden mb-4">
                      {stats.flash_breakdown['1v1'] > 0 && (
                        <div className="bg-brand-600 transition-all duration-500" style={{ width: `${stats.flash_breakdown.pct_1v1}%` }} />
                      )}
                      {stats.flash_breakdown.chouette > 0 && (
                        <div className="bg-accent-pepper transition-all duration-500" style={{ width: `${stats.flash_breakdown.pct_chouette}%` }} />
                      )}
                      {stats.flash_breakdown.tournoi > 0 && (
                        <div className="bg-accent-yellow transition-all duration-500" style={{ width: `${stats.flash_breakdown.pct_tournoi}%` }} />
                      )}
                    </div>
                  )}
                  <div className="space-y-2.5">
                    {([
                      { label: t('admin.section1v1'), icon: Swords, count: stats.flash_breakdown['1v1'], pct: stats.flash_breakdown.pct_1v1, color: 'bg-brand-600', textColor: 'text-brand-600' },
                      { label: t('admin.sectionChouette'), icon: Dices, count: stats.flash_breakdown.chouette, pct: stats.flash_breakdown.pct_chouette, color: 'bg-accent-pepper', textColor: 'text-accent-pepper' },
                      { label: t('admin.sectionTournament'), icon: Trophy, count: stats.flash_breakdown.tournoi, pct: stats.flash_breakdown.pct_tournoi, color: 'bg-accent-yellow', textColor: 'text-accent-yellow' },
                    ] as const).map((row, i) => {
                      const Icon = row.icon;
                      return (
                        <div key={i}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-surface-600">
                              <Icon className={row.textColor} size={14} />
                              {row.label}
                            </span>
                            <span className="text-xs font-bold text-surface-700 tabular-nums">
                              {row.count} <span className="text-surface-400 font-normal">· {row.pct}%</span>
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
                            <div className={`h-full rounded-full ${row.color} transition-all duration-500`} style={{ width: `${row.pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Section: 1 vs 1 */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Swords size={16} className="text-brand-700" />
                {t('admin.section1v1')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-accent-green/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <CheckCircle className="text-accent-green" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-green tabular-nums">{stats.stats_1v1.accepted}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.accepted')}</p>
                  </div>
                  <div className="rounded-xl bg-accent-yellow/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <Clock className="text-accent-yellow" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-yellow tabular-nums">{stats.stats_1v1.pending}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.pending')}</p>
                  </div>
                  <div className="rounded-xl bg-accent-coral/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <XCircle className="text-accent-coral" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-coral tabular-nums">{stats.stats_1v1.declined}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.declined')}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-surface-100 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-2xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_1v1.total}</p>
                    <p className="text-xs text-surface-400 mt-0.5">{t('admin.total1v1')}</p>
                  </div>
                  <div>
                    <p className="text-2xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_1v1.from_flash}</p>
                    <p className="text-xs text-surface-400 mt-0.5">{t('admin.fromFlash1v1')}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-surface-100">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-display font-bold text-brand-700 tabular-nums">
                      {stats.stats_1v1.conversion_rate}%
                    </span>
                    <span className="text-xs text-surface-400">
                      {t('admin.conversionDetail', { accepted: stats.stats_1v1.accepted, total: stats.stats_1v1.total })}
                    </span>
                  </div>
                  <p className="text-xs text-surface-400 mt-1">{t('admin.conversionRate')}</p>
                </div>
              </div>
              {renderTrendCharts(
                stats.stats_1v1.by_day, stats.stats_1v1.by_week,
                'admin.byDay1v1', 'admin.byWeek1v1',
                'admin.byDay1v1Empty', 'admin.byWeek1v1Empty',
                'bg-brand-500'
              )}
            </section>

            {/* Section: Défis classiques */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Handshake size={16} className="text-brand-600" />
                {t('admin.sectionClassic')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-accent-green/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <CheckCircle className="text-accent-green" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-green tabular-nums">{stats.stats_classic.accepted}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.accepted')}</p>
                  </div>
                  <div className="rounded-xl bg-accent-yellow/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <Clock className="text-accent-yellow" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-yellow tabular-nums">{stats.stats_classic.pending}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.pending')}</p>
                  </div>
                  <div className="rounded-xl bg-accent-coral/10 px-3 py-3 text-center">
                    <div className="flex items-center justify-center mb-1">
                      <XCircle className="text-accent-coral" size={16} />
                    </div>
                    <p className="text-2xl font-display font-bold text-accent-coral tabular-nums">{stats.stats_classic.declined}</p>
                    <p className="text-[10px] text-surface-400 font-medium mt-0.5">{t('admin.declined')}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-surface-100">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-display font-bold text-brand-600 tabular-nums">
                      {stats.stats_classic.conversion_rate}%
                    </span>
                    <span className="text-xs text-surface-400">
                      {t('admin.conversionDetail', { accepted: stats.stats_classic.accepted, total: stats.stats_classic.total })}
                    </span>
                  </div>
                  <p className="text-xs text-surface-400 mt-1">{t('admin.classicConversionRate')}</p>
                </div>
              </div>
              {renderTrendCharts(
                stats.stats_classic.by_day, stats.stats_classic.by_week,
                'admin.byDayClassic', 'admin.byWeekClassic',
                'admin.byDayClassicEmpty', 'admin.byWeekClassicEmpty',
                'bg-brand-400'
              )}
            </section>

            {/* Section: Chouette */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Dices size={16} className="text-accent-pepper" />
                {t('admin.sectionChouette')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_chouette.total}</p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.chouetteTotal')}</p>
                  </div>
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_chouette.active}</p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.chouetteActive')}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-surface-100 grid grid-cols-2 gap-4">
                  <div className="flex items-center gap-2">
                    <UsersRound className="text-accent-pepper" size={20} />
                    <div>
                      <p className="text-xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_chouette.participants}</p>
                      <p className="text-xs text-surface-400">{t('admin.chouetteParticipants')}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_chouette.avg_participants}</p>
                    <p className="text-xs text-surface-400">{t('admin.chouetteAvgParticipants')}</p>
                  </div>
                </div>
              </div>
              {renderTrendCharts(
                stats.stats_chouette.by_day, stats.stats_chouette.by_week,
                'admin.byDayChouette', 'admin.byWeekChouette',
                'admin.byDayChouetteEmpty', 'admin.byWeekChouetteEmpty',
                'bg-accent-pepper'
              )}
            </section>

            {/* Section: Tournoi */}
            <section>
              <h2 className="font-display text-base font-bold text-surface-500 uppercase tracking-wide mb-3 px-1 flex items-center gap-2">
                <Trophy size={16} className="text-accent-yellow" />
                {t('admin.sectionTournament')}
              </h2>
              <div className="rounded-2xl bg-white border border-surface-200 p-5 card-shadow space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_tournament.total}</p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.tournamentTotal')}</p>
                  </div>
                  <div>
                    <p className="text-3xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_tournament.drawn}</p>
                    <p className="text-xs text-surface-400 font-medium mt-0.5">{t('admin.tournamentDrawn')}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-surface-100 grid grid-cols-3 gap-3">
                  <div className="flex flex-col items-center text-center">
                    <Target className="text-brand-600 mb-1" size={18} />
                    <p className="text-xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_tournament.matches_played}</p>
                    <p className="text-[10px] text-surface-400">{t('admin.tournamentMatchesPlayed')}</p>
                  </div>
                  <div className="flex flex-col items-center text-center">
                    <Crown className="text-accent-yellow mb-1" size={18} />
                    <p className="text-xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_tournament.champions}</p>
                    <p className="text-[10px] text-surface-400">{t('admin.tournamentChampions')}</p>
                  </div>
                  <div className="flex flex-col items-center text-center">
                    <UsersRound className="text-brand-600 mb-1" size={18} />
                    <p className="text-xl font-display font-bold text-surface-900 tabular-nums">{stats.stats_tournament.participants}</p>
                    <p className="text-[10px] text-surface-400">{t('admin.tournamentParticipants')}</p>
                  </div>
                </div>
              </div>
              {renderTrendCharts(
                stats.stats_tournament.by_day, stats.stats_tournament.by_week,
                'admin.byDayTournament', 'admin.byWeekTournament',
                'admin.byDayTournamentEmpty', 'admin.byWeekTournamentEmpty',
                'bg-accent-yellow'
              )}
            </section>

            {/* Reset button */}
            <button
              onClick={() => setShowResetConfirm(true)}
              className="w-full py-3.5 rounded-2xl bg-white border-2 border-accent-coral/30 text-accent-coral font-semibold flex items-center justify-center gap-2 active:scale-95 transition-transform"
            >
              <RotateCcw size={18} />
              {t('admin.resetStats')}
            </button>
          </div>
        )}
      </div>

      {/* Reset confirmation modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" onClick={() => !resetting && setShowResetConfirm(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-sm bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 rounded-2xl bg-accent-coral/10 flex items-center justify-center mb-4 mx-auto">
              <AlertTriangle className="text-accent-coral" size={28} />
            </div>
            <h3 className="font-display text-lg font-bold text-surface-900 text-center mb-2">
              {t('admin.resetStatsTitle')}
            </h3>
            <p className="text-sm text-surface-500 text-center leading-relaxed mb-5">
              {t('admin.resetStatsDesc')}
            </p>
            {resetError && (
              <p className="text-sm text-accent-coral text-center mb-4">{resetError}</p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => setShowResetConfirm(false)}
                disabled={resetting}
                className="flex-1 py-3.5 rounded-2xl bg-surface-100 text-surface-700 font-semibold active:scale-95 transition-transform disabled:opacity-50"
              >
                {t('admin.resetStatsCancel')}
              </button>
              <button
                onClick={handleReset}
                disabled={resetting}
                className="flex-1 py-3.5 rounded-2xl bg-accent-coral text-white font-bold active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {resetting ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    {t('admin.resetStatsLoading')}
                  </>
                ) : (
                  t('admin.resetStatsConfirm')
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
