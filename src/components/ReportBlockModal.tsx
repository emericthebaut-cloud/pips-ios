import { useState } from 'react';
import { Flag, Ban, X, AlertTriangle, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Player } from '@/types';

interface ReportBlockModalProps {
  player: Player;
  onClose: () => void;
  onReport: (player: Player, reason: string) => Promise<void>;
  onBlock: (player: Player) => Promise<void>;
}

export function ReportBlockModal({ player, onClose, onReport, onBlock }: ReportBlockModalProps) {
  const { t } = useTranslation();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reasons = t('report.reasons', { returnObjects: true }) as string[];

  const handleReport = async (reason: string) => {
    setReporting(true);
    setError(null);
    try {
      await onReport(player, reason);
      setDone(true);
      setTimeout(onClose, 1200);
    } catch {
      setError(t('report.error'));
    } finally {
      setReporting(false);
    }
  };

  const handleBlock = async () => {
    setBlocking(true);
    setError(null);
    try {
      await onBlock(player);
      setDone(true);
      setTimeout(onClose, 1200);
    } catch {
      setError(t('report.error'));
    } finally {
      setBlocking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-6" onClick={onClose}>
      <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-sm bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {done ? (
          <div className="flex flex-col items-center py-6">
            <div className="w-14 h-14 rounded-2xl bg-accent-green/15 flex items-center justify-center mb-3">
              <Flag className="text-accent-green" size={28} />
            </div>
            <p className="font-display text-xl font-bold text-surface-900">{t('report.done')}</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-accent-coral/15 flex items-center justify-center">
                  <Flag className="text-accent-coral" size={24} />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-surface-900">{t('report.title')}</h3>
                  <p className="text-sm font-semibold text-surface-700">{player.name}</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-surface-100 hover:bg-surface-200 flex items-center justify-center"
              >
                <X className="text-surface-700" size={20} />
              </button>
            </div>

            {error && (
              <div className="mb-4 px-4 py-3 rounded-2xl bg-accent-coral/15 border border-accent-coral/40 flex items-start gap-2">
                <AlertTriangle className="text-accent-coral shrink-0 mt-0.5" size={18} />
                <p className="text-sm font-semibold text-accent-coral">{error}</p>
              </div>
            )}

            <p className="text-sm font-bold text-surface-800 mb-2">{t('report.reportReason')}</p>
            <div className="space-y-2 mb-4">
              {reasons.map((reason) => (
                <button
                  key={reason}
                  onClick={() => handleReport(reason)}
                  disabled={reporting || blocking}
                  className="w-full px-4 py-3 rounded-2xl bg-surface-100 hover:bg-surface-200 border border-surface-200 text-left text-[15px] font-semibold text-surface-900 active:scale-98 transition-transform disabled:opacity-50"
                >
                  {reason}
                </button>
              ))}
            </div>

            <div className="relative my-3">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-surface-300" />
              </div>
              <div className="relative flex justify-center">
                <span className="px-3 bg-white text-xs font-semibold uppercase tracking-wide text-surface-600">
                  {t('common.or')}
                </span>
              </div>
            </div>

            <button
              onClick={handleBlock}
              disabled={reporting || blocking}
              className="w-full py-3.5 rounded-2xl bg-accent-coral text-white text-[15px] font-bold tracking-wide active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {blocking ? <Loader2 className="animate-spin" size={20} /> : <Ban size={20} />}
              {t('report.block')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
