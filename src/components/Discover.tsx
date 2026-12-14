import { useRef, useState, useEffect } from 'react';
import type { PointerEvent } from 'react';
import type { Player } from '@/types';
import { SkillBadge, EquipmentBadge, StyleBadge } from './Badges';
import { Undo2, Sparkles, Flag, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface DiscoverProps {
  players: Player[];
  onPass: (player: Player) => void;
  onConnect: (player: Player) => void;
  onReportBlock?: (player: Player) => void;
  onOpenFilters?: () => void;
  activeFilterCount?: number;
  savedIndex?: number;
  onIndexChange?: (index: number) => void;
  isLoading?: boolean;
}

const SWIPE_THRESHOLD = 120;
const FLICK_VELOCITY = 0.65;
const MAX_ROTATION = 14;

export function Discover({ players, onPass, onConnect, onReportBlock, onOpenFilters, activeFilterCount = 0, savedIndex = 0, onIndexChange, isLoading = false }: DiscoverProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(savedIndex);
  const [lastAction, setLastAction] = useState<'pass' | 'connect' | null>(null);
  const [actionTargetId, setActionTargetId] = useState<string | null>(null);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [exitX, setExitX] = useState<number | null>(null);

  const pointerStartX = useRef<number | null>(null);
  const lastMoveX = useRef<number | null>(null);
  const lastMoveTime = useRef<number>(0);
  const velocityRef = useRef(0);
  const isExitingRef = useRef(false);

  const current = players[index];
  const next = players[index + 1];

  useEffect(() => {
    const timer = setTimeout(() => setShowHint(false), 3000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    setShowHint(true);
    const timer = setTimeout(() => setShowHint(false), 3000);
    return () => clearTimeout(timer);
  }, [index]);

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;

  useEffect(() => {
    const cb = onIndexChangeRef.current;
    if (cb) cb(index);
  }, [index]);

  const rotation = Math.min(Math.abs(dragX) / 10, MAX_ROTATION) * (dragX < 0 ? -1 : 1);
  const dragProgress = Math.min(Math.abs(dragX) / SWIPE_THRESHOLD, 1);

  const handleAction = (action: 'pass' | 'connect') => {
    if (!current || isExitingRef.current) return;
    isExitingRef.current = true;
    setActionTargetId(current.id);
    if (action === 'pass') {
      setLastAction('pass');
      setExitX(-window.innerWidth);
      onPass(current);
    } else {
      setLastAction('connect');
      setExitX(window.innerWidth);
      onConnect(current);
    }
    setTimeout(() => {
      setIndex((i) => i + 1);
      setLastAction(null);
      setActionTargetId(null);
      setDragX(0);
      setExitX(null);
      isExitingRef.current = false;
    }, 350);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (isExitingRef.current) return;
    pointerStartX.current = event.clientX;
    lastMoveX.current = event.clientX;
    lastMoveTime.current = Date.now();
    velocityRef.current = 0;
    setIsDragging(true);
    setShowHint(false);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerStartX.current === null) return;
    const dx = event.clientX - pointerStartX.current;
    setDragX(dx);

    const now = Date.now();
    const dt = now - lastMoveTime.current;
    if (dt > 0 && lastMoveX.current !== null) {
      velocityRef.current = (event.clientX - lastMoveX.current) / dt;
    }
    lastMoveX.current = event.clientX;
    lastMoveTime.current = now;
  };

  const handlePointerUp = () => {
    if (pointerStartX.current === null) return;
    pointerStartX.current = null;
    lastMoveX.current = null;
    setIsDragging(false);

    const distance = Math.abs(dragX);
    const velocity = Math.abs(velocityRef.current);

    if (distance > SWIPE_THRESHOLD || velocity > FLICK_VELOCITY) {
      handleAction(dragX > 0 ? 'connect' : 'pass');
    } else {
      setDragX(0);
    }
    velocityRef.current = 0;
  };

  const handleUndo = () => {
    if (index > 0 && !isExitingRef.current) {
      setIndex((i) => i - 1);
      setLastAction(null);
      setActionTargetId(null);
      setDragX(0);
      setExitX(null);
    }
  };

  if (isLoading) {
    return <div className="flex-1 bg-white" />;
  }

  if (!current) {
    return (
      <div className="relative flex-1 flex flex-col items-center justify-center px-8 text-center bg-white">
        {onOpenFilters && (
          <button
            onClick={onOpenFilters}
            className="absolute top-12 left-4 z-20 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm border border-surface-900 flex items-center justify-center text-surface-900 active:scale-90 transition-transform card-shadow"
            aria-label={t('filters.title')}
          >
            <SlidersHorizontal className="text-surface-900 stroke-surface-900" size={18} />
            {activeFilterCount > 0 && (
              <span className="-top-1 -right-1 absolute min-w-[18px] h-[18px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        )}
        <div className="w-24 h-24 rounded-full bg-white flex items-center justify-center mb-6 card-shadow-lg">
          <img src="/bonhomme_detoure.png" alt="" className="w-16 h-16 object-contain" />
        </div>
        <h2 className="text-xl font-bold text-[#2c4a63] mb-2">{t('discover.noMoreTitle')}</h2>
        <p className="text-[#2c4a63]/80 mb-6">{t('discover.noMoreDesc')}</p>
        <button
          onClick={() => setIndex(0)}
          className="px-6 py-3 rounded-xl bg-[#EA9401] text-white font-bold active:scale-95 transition-transform card-shadow"
        >
          {t('discover.restart')}
        </button>
      </div>
    );
  }

  const cardTransform = isExitingRef.current && exitX !== null
    ? `translateX(${exitX}px) rotate(${(exitX / window.innerWidth) * MAX_ROTATION}deg)`
    : dragX !== 0
      ? `translateX(${dragX}px) rotate(${rotation}deg)`
      : '';
  const cardTransition = isExitingRef.current
    ? 'transform 350ms cubic-bezier(0.4, 0, 0.6, 1)'
    : isDragging
      ? 'none'
      : 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1)';

  // Next card scales up as the front card is dragged away
  // During exit, smoothly animate to full size so the handoff is seamless
  const isExiting = isExitingRef.current;
  const nextScale = isExiting ? 1 : 0.92 + dragProgress * 0.08;
  const nextOpacity = isExiting ? 1 : 0.5 + dragProgress * 0.5;
  const nextTranslateY = isExiting ? 0 : 8 - dragProgress * 8;

  return (
    <div className="flex-1 flex flex-col px-4 pt-[72px] pb-2 bg-white relative">
      {/* Undo button — absolute to align with profile icon in top bar */}
      <button
        onClick={handleUndo}
        disabled={index === 0}
        className="absolute top-12 left-4 z-20 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm border border-surface-900 flex items-center justify-center text-surface-900 active:scale-90 transition-transform disabled:opacity-30 card-shadow"
      >
        <Undo2 className="text-surface-900 stroke-surface-900" size={20} />
      </button>

      {/* Report/Block button */}
      {onReportBlock && current && (
        <button
          onClick={() => onReportBlock(current)}
          className="absolute top-12 left-16 z-20 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm border border-surface-900 flex items-center justify-center text-surface-900 active:scale-90 transition-transform card-shadow"
          aria-label={t('discover.reportBlock')}
        >
          <Flag className="text-surface-900 stroke-surface-900" size={18} />
        </button>
      )}

      {/* Filter button — right next to Report/Block flag */}
      {onOpenFilters && (
        <button
          onClick={onOpenFilters}
          className="absolute top-12 left-28 z-20 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm border border-surface-900 flex items-center justify-center text-surface-900 active:scale-90 transition-transform card-shadow"
          aria-label={t('filters.title')}
        >
          <SlidersHorizontal className="text-surface-900 stroke-surface-900" size={18} />
          {activeFilterCount > 0 && (
            <span className=" -top-1 -right-1 absolute min-w-[18px] h-[18px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </button>
      )}

      <div className="h-[600px] relative flex items-center justify-start mt-8 max-w-sm mx-auto w-full">
        {/* Third card (deepest) */}
        {players[index + 2] && (
          <div className="absolute inset-0 scale-[0.84] opacity-25 rounded-3xl overflow-hidden card-shadow">
            <img src={players[index + 2].photo} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Next card */}
        {next && (
          <div
            className="absolute inset-0 rounded-3xl overflow-hidden card-shadow-lg"
            style={{
              transform: `scale(${nextScale}) translateY(${nextTranslateY}px)`,
              opacity: nextOpacity,
              transition: isDragging ? 'none' : 'transform 300ms ease-out, opacity 300ms ease-out',
            }}
          >
            <img src={next.photo} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Current card */}
        <div
          key={current.id}
          className={`absolute inset-0 rounded-3xl overflow-hidden card-shadow-lg ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          style={{
            transform: cardTransform || undefined,
            transition: cardTransition,
            touchAction: 'pan-y',
            zIndex: 10,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div className="relative w-full h-full">
            <img src={current.photo} alt={current.name} className="w-full h-full object-cover" />

            <div className="absolute bottom-0 left-0 right-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />

            {/* CONNECT stamp — scales with drag progress */}
            {dragX > 20 && (
              <div
                className="absolute top-8 left-6 px-5 py-2.5 rounded-xl border-4 font-black text-2xl uppercase tracking-wider bg-white/90 border-accent-cyan text-accent-cyan pointer-events-none"
                style={{
                  transform: `rotate(12deg) scale(${0.6 + dragProgress * 0.5})`,
                  opacity: dragProgress,
                  transition: isDragging ? 'none' : 'opacity 200ms, transform 200ms',
                }}
              >
                {t('discover.connect')}
              </div>
            )}

            {/* PASS stamp — scales with drag progress */}
            {dragX < -20 && (
              <div
                className="absolute top-8 right-6 px-5 py-2.5 rounded-xl border-4 font-black text-2xl uppercase tracking-wider bg-white/90 border-accent-coral text-accent-coral pointer-events-none"
                style={{
                  transform: `rotate(-12deg) scale(${0.6 + dragProgress * 0.5})`,
                  opacity: dragProgress,
                  transition: isDragging ? 'none' : 'opacity 200ms, transform 200ms',
                }}
              >
                {t('discover.pass')}
              </div>
            )}

            {/* Final action stamp during exit animation */}
            {lastAction && actionTargetId === current.id && (
              <div
                className={`absolute top-8 px-5 py-2.5 rounded-xl border-4 font-black text-2xl uppercase tracking-wider bg-white/90 pointer-events-none ${
                  lastAction === 'pass'
                    ? 'right-6 border-accent-coral text-accent-coral -rotate-12'
                    : 'left-6 border-accent-cyan text-accent-cyan rotate-12'
                }`}
                style={{ transform: `${lastAction === 'pass' ? 'rotate(-12deg)' : 'rotate(12deg)'} scale(1.1)` }}
              >
                {lastAction === 'pass' ? t('discover.pass') : t('discover.connected')}
              </div>
            )}

            {/* Swipe hint overlay */}
            {showHint && dragX === 0 && !isExitingRef.current && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-sm animate-pulse">
                  <Sparkles className="text-white/80" size={16} />
                  <span className="text-white/80 text-sm font-medium">{t('discover.swipeHint', { defaultValue: 'Glissez pour naviguer' })}</span>
                </div>
              </div>
            )}

            <div className="absolute bottom-0 left-0 right-0 p-4 pb-3">
              <h2 className="font-display text-3xl font-bold text-white leading-tight">
                {current.name}, <span className="text-white/70 font-medium">{current.age}</span>
              </h2>
              <div className="flex items-center gap-1.5 text-white/80 text-sm mt-0.5">
                {current.neighborhood} · {current.distanceKm < 1 ? t('discover.awayLess') : t('discover.away', { distance: current.distanceKm })}
              </div>

              <div className="flex flex-wrap gap-2 mt-2">
                <SkillBadge skill={current.skill} />
                <EquipmentBadge equipment={current.equipment} />
                <StyleBadge style={current.style} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
