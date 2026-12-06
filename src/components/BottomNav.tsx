import type { TabId } from '@/types';
import { Compass, MessageCircle, Dices, ThumbsUp, Medal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface BottomNavProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  chatCount: number;
  flashCount: number;
  flashResponseCount?: number;
  tournamentReadyCount?: number;
  playerRequestCount?: number;
}

export function BottomNav({ activeTab, onTabChange, chatCount, flashCount, flashResponseCount = 0, tournamentReadyCount = 0, playerRequestCount = 0 }: BottomNavProps) {
  const { t } = useTranslation();
  const allTabs: { id: TabId; label: string; icon: typeof Compass }[] = [
    { id: 'discover', label: t('nav.discover'), icon: Compass },
    { id: 'flash', label: t('nav.flash'), icon: Dices },
    { id: 'chats', label: t('nav.chats'), icon: MessageCircle },
    { id: 'players', label: t('nav.players'), icon: ThumbsUp },
    { id: 'leaderboard', label: t('nav.leaderboard'), icon: Medal },
  ];
  const tabs = allTabs;

  const activeColors: Record<string, string> = {
    discover: 'bg-surface-900 text-white',
    flash: 'bg-surface-900 text-white',
    chats: 'bg-surface-900 text-white',
    players: 'bg-surface-900 text-white',
    leaderboard: 'bg-surface-900 text-white',
  };

  return (
    <div className="shrink-0 px-2 pb-7 pt-2.5 bg-white relative z-10">
      <div className="flex items-center justify-around">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className="flex flex-col items-center gap-1 px-3 py-1 relative"
            >
              <div className="relative">
                {isActive ? (
                  <div className={`w-10 h-10 rounded-2xl ${tab.id === 'leaderboard' && tournamentReadyCount > 0 ? 'bg-accent-flash' : activeColors[tab.id]} flex items-center justify-center card-shadow`}>
                    <tab.icon className="text-white" size={22} strokeWidth={2.5} />
                  </div>

                ) : tab.id === 'leaderboard' && tournamentReadyCount > 0 ? (
                  <div className="w-10 h-10 rounded-2xl bg-accent-flash flex items-center justify-center card-shadow animate-pulse-slow">
                    <tab.icon className="text-white" size={22} strokeWidth={2.5} />
                  </div>
                ) : (
                  <div className="w-10 h-10 flex items-center justify-center">
                    <tab.icon
                      className="text-surface-900"
                      size={24}
                      strokeWidth={2}
                    />
                  </div>
                )}

                {tab.id === 'chats' && chatCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e08600] text-white text-[10px] font-bold flex items-center justify-center">
                    {chatCount}
                  </span>
                )}

                {tab.id === 'flash' && flashCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-[18px] h-[18px] rounded-full bg-[#c9a6d1] border border-[#c9a6d1]/65 text-white text-[10px] font-bold leading-none tabular-nums select-none pointer-events-none flex items-center justify-center">
                    {flashCount}
                  </span>
                )}

                {tab.id === 'flash' && flashResponseCount > 0 && (
                  <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#5bb462] border border-[#5bb462]/60 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                    {flashResponseCount}
                  </span>
                )}

                {tab.id === 'players' && playerRequestCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e08600] text-white text-[10px] font-bold flex items-center justify-center">
                    {playerRequestCount}
                  </span>
                )}

                {tab.id === 'leaderboard' && tournamentReadyCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-accent-flash text-white text-[10px] font-bold flex items-center justify-center">
                    {tournamentReadyCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] font-medium ${
                  isActive ? 'text-surface-900 font-semibold' : 'text-surface-900'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
