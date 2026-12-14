import { useState, useRef, useCallback, useEffect } from 'react';
import { Radio, X, ArrowLeft, Users, Trophy, Loader2, Calendar, Clock, Swords, MapPin, Mail, Check, UserPlus, UserX, Trash2, Crown, FolderDown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useTranslation } from 'react-i18next';
import { moderateText } from '@/lib/moderateText';

interface ContactGroup {
  id: string;
  title: string;
}

interface FlashBroadcastModalProps {
  sessionUserId: string;
  onClose: () => void;
  onBroadcastComplete: (alertId?: string) => void;
}

function buildFlashMessage(gameType: string, dayLabel: string, timeLabel: string, playersNeeded: number): string {
  const when = `${dayLabel} ${timeLabel}`;

  if (gameType === '1v1') {
    return `1 vs 1 ${when}`;
  }
  if (gameType === 'chouette') {
    return `Chouette ${playersNeeded} joueurs ${when}`;
  }
  return `Tournoi ${playersNeeded} joueurs ${when}`;
}

import i18n from '@/lib/i18n';

function formatDateLabel(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);

  if (diffDays === 0) return i18n.t('flash.today');
  if (diffDays === 1) return i18n.t('flash.tomorrow');
  if (diffDays > 1 && diffDays < 7) {
    const days = i18n.t('flash.days', { returnObjects: true }) as string[];
    return days[date.getDay()];
  }
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function getMinDate(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

function getMaxDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split('T')[0];
}

function formatTimeLabel(timeStr: string): string {
  const [h, m] = timeStr.split(':');
  const hh = parseInt(h, 10);
  const mm = parseInt(m, 10);
  if (mm === 0) return `${hh}h00`;
  return `${hh}h${String(mm).padStart(2, '0')}`;
}

interface TournoiParticipant {
  email: string;
  found: boolean;
  name: string | null;
  photo: string | null;
  skill: string | null;
  userId: string | null;
}

export function FlashBroadcastModal({ sessionUserId, onClose, onBroadcastComplete }: FlashBroadcastModalProps) {
  const { t } = useTranslation();
  const [gameType, setGameType] = useState<'1v1' | 'chouette' | 'tournoi'>('1v1');
  const [chouettePlayers, setChouettePlayers] = useState(3);
  const [tournoiPlayers, setTournoiPlayers] = useState(4);
  const [creatorParticipates, setCreatorParticipates] = useState(true);
  const [date, setDate] = useState('');
  const [timeValue, setTimeValue] = useState('');
  const [radiusKm, setRadiusKm] = useState(5);
  const [venue, setVenue] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const broadcastingRef = useRef(false);

  useEffect(() => {
    requestAnimationFrame(() => {
      contentRef.current?.scrollTo({ top: 0 });
    });
  }, [gameType]);

  const [emailInput, setEmailInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [participants, setParticipants] = useState<TournoiParticipant[]>([]);
  const [creatorProfile, setCreatorProfile] = useState<{ name: string; photo: string } | null>(null);

  const [contactGroups, setContactGroups] = useState<ContactGroup[]>([]);
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [importingGroup, setImportingGroup] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.from('profiles').select('name, photo').eq('id', sessionUserId).single()
      .then(({ data }) => {
        if (data) setCreatorProfile({ name: (data as { name: string; photo: string }).name, photo: (data as { name: string; photo: string }).photo });
      });
  }, [sessionUserId]);

  const dayLabel = date ? formatDateLabel(date) : '';
  const timeLabel = timeValue ? formatTimeLabel(timeValue) : '';
  const fullTime = date && timeValue ? `${dayLabel} ${timeLabel}` : '';

  const foundCount = participants.filter((p) => p.found).length;

  const addEmail = useCallback(async (rawEmail: string) => {
    const email = rawEmail.trim();
    if (!email || !email.includes('@')) return;
    if (participants.some((p) => p.email.toLowerCase() === email.toLowerCase())) return;

    setLookingUp(true);
    let result: TournoiParticipant = { email, found: false, name: null, photo: null, skill: null, userId: null };

    if (supabase) {
      const { data } = await supabase.rpc('lookup_pips_user', { p_email: email });
      const row = (data as { user_id: string; name: string; photo: string; skill: string }[] | null)?.[0];
      if (row) {
        result = { email, found: true, name: row.name, photo: row.photo, skill: row.skill, userId: row.user_id };
      }
    }

    setParticipants((prev) => [...prev, result]);
    setLookingUp(false);
    setEmailInput('');
  }, [participants]);

  const removeParticipant = useCallback((email: string) => {
    setParticipants((prev) => prev.filter((p) => p.email !== email));
  }, []);

  const loadContactGroups = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('contact_groups')
      .select('id, title')
      .eq('owner_id', sessionUserId)
      .order('created_at', { ascending: false });
    setContactGroups((data as ContactGroup[]) ?? []);
  }, [sessionUserId]);

  const importGroup = useCallback(async (groupId: string) => {
    if (!supabase) return;
    setImportingGroup(true);

    const { data: memberRows } = await supabase
      .from('contact_group_members')
      .select('contact_id')
      .eq('group_id', groupId);

    const memberIds = ((memberRows as { contact_id: string }[] | null) ?? []).map((m) => m.contact_id);
    if (memberIds.length === 0) {
      setImportingGroup(false);
      setShowGroupPicker(false);
      return;
    }

    const { data: contactRows } = await supabase
      .from('contacts')
      .select('email, name')
      .in('id', memberIds);

    const contacts = (contactRows as { email: string; name: string | null }[] | null) ?? [];

    for (const contact of contacts) {
      const email = contact.email.trim().toLowerCase();
      if (participants.some((p) => p.email.toLowerCase() === email)) continue;

      let result: TournoiParticipant = { email, found: false, name: contact.name, photo: null, skill: null, userId: null };
      const { data } = await supabase.rpc('lookup_pips_user', { p_email: email });
      const row = (data as { user_id: string; name: string; photo: string; skill: string }[] | null)?.[0];
      if (row) {
        result = { email, found: true, name: row.name, photo: row.photo, skill: row.skill, userId: row.user_id };
      }
      setParticipants((prev) => [...prev, result]);
    }

    setImportingGroup(false);
    setShowGroupPicker(false);
  }, [participants]);

  const handleEmailKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addEmail(emailInput);
    }
  };

  const handleBroadcast = async () => {
    if (!supabase || !date || !timeValue) return;
    if (broadcastingRef.current) return;
    broadcastingRef.current = true;
    setBroadcasting(true);
    setBroadcastError(null);

    // Validate user-entered text fields through moderation
    const textsToCheck: string[] = [];
    if (venue.trim()) textsToCheck.push(venue.trim());
    if (tournamentName.trim()) textsToCheck.push(tournamentName.trim());
    for (const text of textsToCheck) {
      const moderation = await moderateText(text);
      if (!moderation.approved) {
        setBroadcastError(t('moderation.textRejected'));
        setBroadcasting(false);
        broadcastingRef.current = false;
        return;
      }
    }

    const playersNeeded = gameType === '1v1' ? 2 : gameType === 'chouette' ? chouettePlayers : tournoiPlayers;
    const flashMessage = buildFlashMessage(gameType, dayLabel, timeLabel, playersNeeded);

    const scheduledAt = date && timeValue ? new Date(`${date}T${timeValue}:00`).toISOString() : null;

    const { data: alertId, error: alertError } = await supabase
      .rpc('create_flash_alert', {
        p_message: flashMessage,
        p_venue: gameType === 'tournoi' ? venue.trim() : '',
        p_game_time: fullTime,
        p_players_needed: playersNeeded,
        p_game_type: gameType,
        p_radius_km: radiusKm,
        p_creator_participates: gameType === 'tournoi' ? creatorParticipates : true,
        p_bye_participates: false,
        p_scheduled_at: scheduledAt,
        p_tournament_name: gameType === 'tournoi' ? tournamentName.trim() || null : null,
      });

    if (alertError || !alertId) {
      setBroadcastError(alertError?.message ?? t('errors.unknown'));
      setBroadcasting(false);
      broadcastingRef.current = false;
      return;
    }

    if (gameType === 'tournoi' && participants.length > 0) {
      const rows = participants.map((p) => ({
        flash_alert_id: alertId as string,
        email: p.email,
        user_id: p.userId,
      }));
      const { error: insertError } = await supabase.from('tournament_participants').insert(rows);
      if (insertError) {
        setBroadcastError(insertError.message);
        setBroadcasting(false);
        broadcastingRef.current = false;
        return;
      }
    }

    setBroadcasting(false);
    broadcastingRef.current = false;
    onBroadcastComplete(alertId as string);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-md bg-white rounded-b-3xl border-b border-[#EA9401] animate-slide-down max-h-[100dvh] flex flex-col card-shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-6 pt-12 pb-3 shrink-0">
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white flex items-center justify-center active:scale-90 transition-transform card-shadow"
            aria-label={t('common.close')}
          >
            <ArrowLeft size={20} className="text-[#2c4a63]" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-[#2c4a63] flex items-center justify-center">
              <Radio className="text-white" size={20} />
            </div>
            <h2 className="font-display text-xl font-bold text-[#2c4a63]">{t('flash.createGame')}</h2>
          </div>
        </div>

        <div ref={contentRef} className="px-6 pb-28 pt-2 overflow-y-auto space-y-4 flex-1 min-h-0">
          {broadcastError && (
            <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200">
              <p className="text-sm text-red-600 font-medium">{broadcastError}</p>
            </div>
          )}
          <div>
            <label className="text-sm text-[#2c4a63] mb-2 block font-medium">{t('flash.gameType')}</label>
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => setGameType('1v1')}
                className={`py-4 rounded-2xl font-bold transition-all flex flex-col items-center justify-between gap-2 ${
                  gameType === '1v1'
                    ? 'bg-[#EA9401] text-white card-shadow'
                    : 'bg-[#FFF5E4] text-[#EA9401] border border-[#EA9401]'
                }`}
              >
                <span className="h-[44px] flex items-center justify-center shrink-0">
                  <Swords size={33} strokeWidth={1.5} />
                </span>
                <span className="text-xs leading-tight">{t('flash.1v1')}</span>
              </button>
              <button
                onClick={() => setGameType('chouette')}
                className={`py-4 rounded-2xl font-bold transition-all flex flex-col items-center justify-between gap-2 ${
                  gameType === 'chouette'
                    ? 'bg-[#EA9401] text-white card-shadow'
                    : 'bg-[#FFF5E4] text-[#EA9401] border border-[#EA9401]'
                }`}
              >
                <span className="h-[44px] flex items-center justify-center shrink-0">
                  <span
                    role="img"
                    aria-label={t('flash.chouette')}
                    className="w-[42px] h-[42px] shrink-0 inline-block bg-current"
                    style={{
                      WebkitMaskImage: "url('/tete_de_chouette.png')",
                      WebkitMaskRepeat: 'no-repeat',
                      WebkitMaskPosition: 'center',
                      WebkitMaskSize: 'contain',
                      maskImage: "url('/tete_de_chouette.png')",
                      maskRepeat: 'no-repeat',
                      maskPosition: 'center',
                      maskSize: 'contain',
                    }}
                  />
                </span>
                <span className="text-xs leading-tight">{t('flash.chouette')}</span>
              </button>
              <button
                onClick={() => setGameType('tournoi')}
                className={`py-4 rounded-2xl font-bold transition-all flex flex-col items-center justify-between gap-2 ${
                  gameType === 'tournoi'
                    ? 'bg-[#EA9401] text-white card-shadow'
                    : 'bg-[#FFF5E4] text-[#EA9401] border border-[#EA9401]'
                }`}
              >
                <span className="h-[44px] flex items-center justify-center shrink-0">
                  <Trophy size={33} strokeWidth={1.5} />
                </span>
                <span className="text-xs leading-tight">{t('flash.tournoi')}</span>
              </button>
            </div>
          </div>

          {gameType === 'tournoi' && (
            <div>
              <label className="text-sm text-[#2c4a63] mb-2 block font-medium flex items-center gap-1.5">
                <Trophy size={14} className="text-[#EA9401]" />
                {t('flash.tournamentName')}
              </label>
              <div className="relative">
                <Trophy size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#EA9401] pointer-events-none" />
                <input
                  type="text"
                  value={tournamentName}
                  onChange={(e) => setTournamentName(e.target.value)}
                  placeholder={t('flash.tournamentNamePlaceholder')}
                  maxLength={50}
                  className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-surface-200 text-[#EA9401] focus:border-[#EA9401] focus:outline-none transition-colors placeholder:text-[#EA9401]"
                />
              </div>
            </div>
          )}

          {gameType === 'tournoi' && (
            <div className="px-4 py-4 rounded-2xl bg-[#FFF5E4] border border-surface-200">
              <div className="flex items-center justify-between mb-3">
                <label className="text-sm text-[#2c4a63] font-medium flex items-center gap-1.5">
                  <Trophy size={14} className="text-[#EA9401]" />
                  {t('flash.playerCountInclYouOpt', { inclYou: creatorParticipates ? t('flash.inclYou') : '' })}
                </label>
                <span className="text-lg font-bold text-[#2c4a63] tabular-nums">{tournoiPlayers}</span>
              </div>
              <input
                type="range"
                min={2}
                max={64}
                value={tournoiPlayers}
                onChange={(e) => setTournoiPlayers(Number(e.target.value))}
                className="radius-slider"
              />
              <div className="flex items-center justify-between mt-1 text-[10px] text-[#EA9401] font-medium">
                <span>2</span>
                <span>64</span>
              </div>
            </div>
          )}

          {gameType === 'tournoi' && (
            <div className="px-4 py-4 rounded-2xl bg-[#FFF5E4] border border-surface-200 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm text-[#2c4a63] font-medium flex items-center gap-1.5">
                  <Mail size={14} className="text-[#EA9401]" />
                  {t('flash.participantList')}
                </label>
                {(participants.length > 0 || creatorParticipates) && (
                  <span className="text-xs text-[#2c4a63]">
                    {foundCount + (creatorParticipates ? 1 : 0)} {foundCount + (creatorParticipates ? 1 : 0) > 1 ? t('common.playersMany') : t('common.playersOne')}
                  </span>
                )}
              </div>

              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#EA9401] pointer-events-none" />
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onKeyDown={handleEmailKeyDown}
                  placeholder={t('flash.emailPlaceholder')}
                  disabled={lookingUp}
                  className="w-full pl-11 pr-12 py-3 rounded-xl bg-white border border-surface-200 text-[#EA9401] text-sm focus:border-[#EA9401] focus:outline-none transition-colors disabled:opacity-50 placeholder:text-[#EA9401]"
                />
                <button
                  onClick={() => addEmail(emailInput)}
                  disabled={!emailInput.includes('@') || lookingUp}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-[#EA9401] flex items-center justify-center disabled:opacity-30 active:scale-90 transition-transform"
                >
                  {lookingUp ? <Loader2 size={16} className="text-white animate-spin" /> : <UserPlus size={16} className="text-white" />}
                </button>
              </div>
              <p className="text-[10px] text-[#2c4a63]">{t('flash.emailHint')}</p>

              {showGroupPicker ? (
                <div className="rounded-xl bg-[#FFF5E4] border border-surface-200 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#2c4a63] uppercase tracking-wide">{t('flash.chooseGroup')}</p>
                    <button onClick={() => setShowGroupPicker(false)} className="w-7 h-7 rounded-lg bg-[#FFF5E4] flex items-center justify-center">
                      <X size={14} className="text-[#EA9401]" />
                    </button>
                  </div>
                  {importingGroup ? (
                    <div className="flex items-center justify-center py-3">
                      <Loader2 size={18} className="text-[#EA9401] animate-spin" />
                    </div>
                  ) : contactGroups.length === 0 ? (
                    <p className="text-xs text-[#2c4a63] text-center py-3">{t('flash.noGroups')}</p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto no-scrollbar">
                      {contactGroups.map((group) => (
                        <button
                          key={group.id}
                          onClick={() => importGroup(group.id)}
                          className="w-full flex items-center gap-3 p-2.5 rounded-lg bg-[#FFF5E4] border border-surface-200 active:scale-95 transition-transform text-left"
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#EA9401] flex items-center justify-center shrink-0">
                            <Users size={15} className="text-white" />
                          </div>
                          <p className="text-sm text-[#2c4a63] font-semibold truncate flex-1">{group.title}</p>
                          <FolderDown size={15} className="text-[#EA9401] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => { loadContactGroups(); setShowGroupPicker(true); }}
                  className="w-full py-2.5 rounded-xl bg-[#EA9401] border border-[#EA9401] text-white text-sm font-medium flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <FolderDown size={15} className="text-white" />
                  {t('flash.importFromGroup')}
                </button>
              )}

              <button
                onClick={() => setCreatorParticipates((v) => !v)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border bg-[#EA9401] border-[#EA9401] transition-colors"
              >
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-white/15">
                  <Trophy size={18} className="text-white" />
                </div>
                <div className="flex-1 text-left">
                  <p className="text-sm font-semibold text-white">
                    {creatorParticipates ? t('flash.iParticipate') : t('flash.organizerOnly')}
                  </p>
                  <p className="text-[10px] text-white/80">{t('flash.tapToChange')}</p>
                </div>
                <div className={`w-11 h-6 rounded-full transition-colors shrink-0 relative ${creatorParticipates ? 'bg-white/30' : 'bg-[#EA9401]/25'}`}>
                  <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${creatorParticipates ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
                </div>
              </button>

              {(creatorParticipates || participants.length > 0) && (
                <div className="space-y-2 mt-2 max-h-64 overflow-y-auto no-scrollbar pr-1">
                  {creatorParticipates && creatorProfile && (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl border bg-[#EA9401] border-[#EA9401]">
                      {creatorProfile.photo ? (
                        <img src={creatorProfile.photo} alt="" loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0 ring-2 ring-white" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                          <Crown size={16} className="text-white" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{creatorProfile.name}</p>
                        <p className="text-[10px] text-white/90">{t('flash.organizer')}</p>
                      </div>
                    </div>
                  )}
                  {participants.map((p) => (
                    <div
                      key={p.email}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors shrink-0 ${
                        p.found
                          ? 'bg-[#EA9401] border-[#EA9401]'
                          : 'bg-[#FFF5E4] border-surface-200'
                      }`}
                    >
                      {p.found && p.photo ? (
                        <img src={p.photo} alt="" loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${p.found ? 'bg-[#EA9401]' : 'bg-[#FFF5E4]'}`}>
                          {p.found ? <Check size={16} className="text-white" /> : <UserX size={16} className="text-[#EA9401]" />}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        {p.found ? (
                          <>
                            <p className="text-sm font-semibold text-white truncate">{p.name}</p>
                            <p className="text-[10px] text-white/85 truncate">{p.email}</p>
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-semibold text-[#2c4a63] truncate">{p.email}</p>
                            <p className="text-[10px] text-[#2c4a63]">{t('flash.notOnPips')}</p>
                          </>
                        )}
                      </div>
                      <button
                        onClick={() => removeParticipant(p.email)}
                        className="w-7 h-7 rounded-lg bg-[#FFF5E4] flex items-center justify-center active:scale-90 transition-transform shrink-0"
                      >
                        <Trash2 size={14} className="text-[#EA9401]" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {gameType === 'tournoi' && (
            <div>
              <label className="text-sm text-[#2c4a63] mb-2 block font-medium flex items-center gap-1.5">
                <MapPin size={14} className="text-[#EA9401]" />
                {t('flash.venue')}
              </label>
              <div className="relative">
                <MapPin size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#EA9401] pointer-events-none" />
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder={t('flash.venuePlaceholder')}
                  className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-surface-200 text-[#EA9401] focus:border-[#EA9401] focus:outline-none transition-colors placeholder:text-[#EA9401]"
                />
              </div>
            </div>
          )}

          <div className="min-w-0 max-w-full overflow-hidden">
            <label className="text-sm text-[#2c4a63] mb-2 block font-medium">{t('flash.date')}</label>
            <div className="relative w-full max-w-full overflow-hidden rounded-2xl bg-white border border-surface-200 focus-within:border-[#EA9401] transition-colors">
              <Calendar size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#EA9401] pointer-events-none z-10" />
              <input
                type="date"
                value={date}
                min={getMinDate()}
                max={getMaxDate()}
                onChange={(e) => {
                  setDate(e.target.value);
                  setTimeValue('');
                }}
                className="block w-full min-w-0 max-w-full pl-12 pr-3 py-3 bg-transparent text-[#EA9401] text-sm focus:outline-none [color-scheme:light] appearance-none"
              />
            </div>
          </div>

          <div className="min-w-0 max-w-full overflow-hidden">
            <label className="text-sm text-[#2c4a63] mb-2 block font-medium flex items-center gap-1.5">
              <Clock size={14} className="text-[#EA9401]" />
              {t('flash.time')}
            </label>
            <div className="relative w-full max-w-full overflow-hidden rounded-2xl bg-white border border-surface-200 focus-within:border-[#EA9401] transition-colors">
              <Clock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#EA9401] pointer-events-none z-10" />
              <input
                type="time"
                value={timeValue}
                disabled={!date}
                onChange={(e) => setTimeValue(e.target.value)}
                className="block w-full min-w-0 max-w-full pl-12 pr-3 py-3 bg-transparent text-[#EA9401] text-sm focus:outline-none [color-scheme:light] appearance-none disabled:opacity-40"
              />
            </div>
          </div>

          {gameType === 'chouette' && (
            <div className="px-4 py-4 rounded-2xl bg-[#FFF5E4] border border-surface-200">
              <div className="flex items-center justify-between mb-3">
                <label className="text-sm text-[#2c4a63] font-medium">{t('flash.chouettePlayers')}</label>
                <span className="text-lg font-bold text-[#2c4a63] tabular-nums">{chouettePlayers}</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={chouettePlayers}
                onChange={(e) => setChouettePlayers(Number(e.target.value))}
                className="radius-slider"
              />
              <div className="flex items-center-between mt-1 text-[10px] text-[#EA9401] font-medium flex justify-between">
                <span>0</span>
                <span>32</span>
              </div>
            </div>
          )}

          <div className="px-4 py-4 rounded-2xl bg-[#FFF5E4] border border-surface-200">
            <div className="flex items-center justify-between mb-3">
              <label className="text-sm text-[#2c4a63] font-medium flex items-center gap-1.5">
                <MapPin size={14} className="text-[#EA9401]" />
                {t('flash.broadcastRadius')}
              </label>
              <span className="text-lg font-bold text-[#2c4a63] tabular-nums">{radiusKm} km</span>
            </div>
            <input
              type="range"
              min={0}
              max={30}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="radius-slider"
            />
            <div className="flex items-center justify-between mt-1 text-[10px] text-[#EA9401] font-medium">
              <span>0 km</span>
              <span>30 km</span>
            </div>
          </div>

          {fullTime && (
            <div className="px-4 py-3 rounded-2xl bg-[#EA9401] border border-[#EA9401] text-white">
              <p className="text-[10px] text-white font-bold uppercase tracking-wider mb-1">{t('flash.messagePreview')}</p>
              <p className="text-sm text-white font-medium leading-relaxed">
                {buildFlashMessage(gameType, dayLabel, timeLabel, gameType === '1v1' ? 2 : gameType === 'chouette' ? chouettePlayers : tournoiPlayers)}
              </p>
              {gameType === 'tournoi' && tournamentName.trim() && (
                <p className="text-sm text-white font-bold mt-1">{tournamentName.trim()}</p>
              )}
              {gameType === 'tournoi' && venue.trim() && (
                <p className="text-xs text-white mt-1 flex items-center gap-1">
                  <MapPin size={12} className="text-white" />
                  {venue.trim()}
                </p>
              )}
            </div>
          )}

          <button
            onClick={handleBroadcast}
            disabled={!date || !timeValue || broadcasting || (gameType === 'tournoi' ? tournoiPlayers < 2 : false)}
            className="w-full py-4 rounded-2xl bg-[#EA9401] text-white font-bold text-lg active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-30 card-shadow"
          >
            {broadcasting ? <Loader2 size={20} className="animate-spin" /> : <Radio size={20} />}
            {broadcasting ? t('flash.broadcasting') : t('flash.broadcastBtn', { radius: radiusKm })}
          </button>
        </div>
      </div>
    </div>
  );
}
