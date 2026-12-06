import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, MapPin, Check, X, Zap, Loader2, ThumbsUp } from 'lucide-react';
import type { Player } from '@/types';
import { SkillBadge, EquipmentBadge, StyleBadge } from '@/components/Badges';

export interface MatchRequestItem {
  matchId: string;
  player: Player;
  flashMessage?: string;
  flashVenue?: string;
  flashTime?: string;
}

interface MatchRequestsProps {
  requests: MatchRequestItem[];
  onAccept: (matchId: string) => void;
  onDecline: (matchId: string) => void;
  onBack: () => void;
}

export function MatchRequests({ requests, onAccept, onDecline }: MatchRequestsProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<MatchRequestItem | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const handleAccept = async (matchId: string) => {
    setActionLoading(matchId);
    await onAccept(matchId);
    setActionLoading(null);
    setSelected(null);
  };

  const handleDecline = async (matchId: string) => {
    setActionLoading(matchId);
    await onDecline(matchId);
    setActionLoading(null);
    setSelected(null);
  };

  // ---- Detail view: centered card with margins, like Discover, no scroll ----
  if (selected) {
    const { player, matchId, flashMessage, flashVenue, flashTime } = selected;

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white animate-slide-up">
        {/* Header with back button */}
        <div className="px-5 pt-12 pb-3 shrink-0 flex items-center gap-3">
          <button
            onClick={() => setSelected(null)}
            className="w-10 h-10 rounded-xl bg-white flex items-center justify-center active:scale-90 transition-transform card-shadow"
          >
            <ArrowLeft size={20} className="text-[#2c4a63]" />
          </button>
        </div>

            {/* Centered card — same style as Discover */}
                    <div className="flex-1 flex items-center justify-center px-5 pb-5 min-h-0">
                      <div className="relative w-full h-full max-w-sm rounded-3xl overflow-hidden card-shadow-lg">
                        <img src={player.photo} alt={player.name} className="w-full h-full object-cover object-top" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

            {/* Flash badge — top-right */}
            {flashMessage && (
              <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-yellow/90 backdrop-blur-sm">
                <Zap size={14} className="text-white" />
                <span className="text-xs font-bold text-white">{t('chats.createGameLabel')}</span>
              </div>
            )}

            {/* Bottom overlay: name, location, badges, buttons */}
            <div className="absolute bottom-0 left-0 right-0 p-5">
              {/* Name + age */}
              <h2 className="font-display text-3xl font-bold text-white leading-tight mb-1">
                {player.name}, <span className="text-white/70 font-medium">{player.age}</span>
              </h2>

              {/* Location */}
              <div className="flex items-center gap-1.5 text-white/85 text-sm mb-1">
                <MapPin size={14} className="shrink-0" />
                {player.neighborhood}
                {player.distanceKm > 0 && (
                  <span className="text-white/60">· {player.distanceKm < 1 ? t('discover.awayLess') : t('discover.away', { distance: player.distanceKm })}</span>
                )}
              </div>

              {/* Flash venue */}
              {flashVenue && (
                <div className="flex items-center gap-1.5 text-white/70 text-xs mb-2">
                  <MapPin size={12} className="shrink-0" />
                  {flashVenue}
                  {flashTime && <span>· {flashTime}</span>}
                </div>
              )}

              {/* Flash message */}
              {flashMessage && (
                <p className="text-sm text-white/80 leading-relaxed mb-3 line-clamp-2">{flashMessage}</p>
              )}

              {/* Badges */}
              <div className="flex flex-wrap gap-2 mb-4">
                <SkillBadge skill={player.skill} />
                <EquipmentBadge equipment={player.equipment} />
                <StyleBadge style={player.style} />
              </div>

              {/* Accept / Refuse buttons */}
              <div className="flex gap-3">
                <button
                  onClick={() => handleDecline(matchId)}
                  disabled={actionLoading === matchId}
                  className="flex-1 py-3.5 rounded-2xl bg-white/90 backdrop-blur-sm text-accent-coral font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
                >
                  {actionLoading === matchId ? <Loader2 size={20} className="animate-spin" /> : <X size={20} />}
                  {t('chats.decline')}
                </button>
                <button
                  onClick={() => handleAccept(matchId)}
                  disabled={actionLoading === matchId}
                  className="flex-1 py-3.5 rounded-2xl bg-accent-green text-white font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
                >
                  {actionLoading === matchId ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} />}
                  {t('chats.accept')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- Grid view: 2-column vignettes ----
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-5 pt-12 pb-3 shrink-0 flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-surface-900 flex items-center justify-center card-shadow">
            <ThumbsUp className="text-white" size={20} strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold leading-tight text-[#2c4a63]">{t('matchRequests.title')}</h1>
            <p className="text-xs text-[#5a8fae]">{t('matchRequests.subtitle', { count: requests.length })}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-8">
        {requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-full bg-surface-900 flex items-center justify-center mb-4">
              <ThumbsUp className="text-white" size={28} />
            </div>
            <p className="font-semibold text-[#2c4a63]">{t('matchRequests.empty')}</p>
            <p className="text-sm text-[#5a8fae] mt-1">{t('matchRequests.emptyDesc')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {requests.map((req) => {
              const { player, flashMessage } = req;
              return (
                <button
                  key={req.matchId}
                  onClick={() => setSelected(req)}
                  className="relative rounded-2xl overflow-hidden card-shadow active:scale-95 transition-transform text-left"
                >
                  <div className="aspect-[3/4] w-full">
                    <img src={player.photo} alt={player.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />

                  {flashMessage && (
                    <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-yellow/90 backdrop-blur-sm">
                      <Zap size={10} className="text-white" />
                      <span className="text-[9px] font-bold text-white">{t('chats.createGameLabel')}</span>
                    </div>
                  )}

                  <div className="absolute bottom-0 left-0 right-0 p-3">
                    <h3 className="font-display text-base font-bold text-white leading-tight truncate">
                      {player.name}, <span className="text-white/70 font-medium">{player.age}</span>
                    </h3>
                    <div className="flex items-center gap-1 text-white/80 text-xs mt-0.5">
                      <MapPin size={10} className="shrink-0" />
                      <span className="truncate">{player.neighborhood}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
