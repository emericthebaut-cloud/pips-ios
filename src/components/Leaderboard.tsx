import { useCallback, useEffect, useRef, useState } from 'react';
import { Medal, Crown, Loader2, Shuffle, Swords, Dices, RotateCcw, UserX, UserPlus, Mail, Check, Trash2, Clock, X, ArrowLeft, Calendar } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SkillBadge, EquipmentBadge, StyleBadge } from '@/components/Badges';
import type { SkillLevel, EquipmentStatus, StylePreference } from '@/types';
import { useTranslation } from 'react-i18next';

interface LeaderboardEntry {
  id: string;
  name: string;
  photo: string;
  wins: number;
  losses: number;
  skill: SkillLevel | null;
  equipment: EquipmentStatus;
  style: StylePreference;
}

interface BracketMatch {
  id: string;
  round: number;
  match_index: number;
  player1_id: string | null;
  player2_id: string | null;
  winner_id: string | null;
}

interface TournamentAlert {
  id: string;
  message: string;
  venue: string;
  isOrganizer: boolean;
  tournamentName: string | null;
  game_time: string | null;
  hasBracket: boolean;
}

interface LeaderboardProps {
  sessionUserId: string;
}

const BYE_ID = '00000000-0000-0000-0000-000000000000';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function Leaderboard({ sessionUserId }: LeaderboardProps) {
  const { t } = useTranslation();
  const [tournamentAlerts, setTournamentAlerts] = useState<TournamentAlert[]>([]);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<LeaderboardEntry[]>([]);
  const [bracket, setBracket] = useState<BracketMatch[]>([]);
  const [bracketLoading, setBracketLoading] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [acceptedCount, setAcceptedCount] = useState(0);
  const [byeParticipates, setByeParticipates] = useState(false);
  const [creatorParticipates, setCreatorParticipates] = useState(true);

  // Player management state (organizer only)
  const [inviteList, setInviteList] = useState<{ email: string; userId: string | null; name: string | null; photo: string | null; found: boolean; qualified: boolean; accepted: boolean }[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [addingError, setAddingError] = useState<string | null>(null);

  // Profile name cache
  const [nameMap, setNameMap] = useState<Map<string, LeaderboardEntry>>(new Map());
  const nameMapRef = useRef(nameMap);
  nameMapRef.current = nameMap;

  // Load all profiles once for name/photo lookup
  useEffect(() => {
    if (!supabase) return;
    supabase.from('profiles').select('id, name, photo, skill, equipment, style').then(({ data }) => {
      const map = new Map<string, LeaderboardEntry>();
      for (const p of data ?? []) {
        map.set(p.id, { id: p.id, name: p.name, photo: p.photo, wins: 0, losses: 0, skill: p.skill, equipment: p.equipment, style: p.style });
      }
      setNameMap(map);
    });
  }, []);

  // Load tournament alerts: ones the user organized + ones they're invited to
  const loadTournamentAlerts = useCallback(async () => {
    if (!supabase) return;

    // Tournaments organized by this user
    const { data: organized } = await supabase
      .from('flash_alerts')
      .select('id, message, venue, game_type, creator_id, tournament_name, game_time')
      .eq('game_type', 'tournoi')
      .eq('creator_id', sessionUserId)
      .order('created_at', { ascending: false });

    // Tournaments where this user is a participant
    const { data: partiRows } = await supabase
      .from('tournament_participants')
      .select('flash_alert_id')
      .eq('user_id', sessionUserId);

    const partiAlertIds = (partiRows ?? []).map((r: { flash_alert_id: string }) => r.flash_alert_id);
    let invited: { id: string; message: string; venue: string; creator_id: string }[] = [];
    if (partiAlertIds.length > 0) {
      const { data: invitedAlerts } = await supabase
        .from('flash_alerts')
        .select('id, message, venue, creator_id, tournament_name, game_time')
        .in('id', partiAlertIds)
        .eq('game_type', 'tournoi')
        .order('created_at', { ascending: false });
      invited = (invitedAlerts as { id: string; message: string; venue: string; creator_id: string; tournament_name: string | null; game_time: string | null }[]) ?? [];
    }

    const organizedAlerts = (organized as { id: string; message: string; venue: string; creator_id: string; tournament_name: string | null; game_time: string | null }[]) ?? [];
    const all = [...organizedAlerts, ...invited.filter((a) => a.creator_id !== sessionUserId)];
    // Deduplicate by id
    const seen = new Set<string>();
    const deduped = all.filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });

    // Check which tournaments already have brackets
    const allAlertIds = deduped.map((a) => a.id);
    const { data: bracketRows } = await supabase
      .from('tournament_matches')
      .select('flash_alert_id')
      .in('flash_alert_id', allAlertIds);
    const bracketSet = new Set((bracketRows ?? []).map((r: { flash_alert_id: string }) => r.flash_alert_id));

    if (deduped.length > 0) {
      setTournamentAlerts(deduped.map((a) => ({
        id: a.id,
        message: a.message,
        venue: a.venue,
        isOrganizer: a.creator_id === sessionUserId,
        tournamentName: a.tournament_name ?? null,
        game_time: a.game_time ?? null,
        hasBracket: bracketSet.has(a.id),
      })));
    } else {
      setTournamentAlerts([]);
    }
  }, [sessionUserId, selectedAlertId]);

  // Load participants and existing bracket — no dependency on nameMap
  const loadBracketData = useCallback(async (alertId: string) => {
    if (!supabase) return;
    setBracketLoading(true);
    setDrawError(null);

    // Existing bracket — load first so it shows immediately
    const { data: matches, error: matchErr } = await supabase
      .from('tournament_matches')
      .select('id, round, match_index, player1_id, player2_id, winner_id')
      .eq('flash_alert_id', alertId)
      .order('round', { ascending: true })
      .order('match_index', { ascending: true });
    setBracket((matches as BracketMatch[]) ?? []);

    // Participants from the email-based tournament_participants table
    const { data: partiRows } = await supabase
      .from('tournament_participants')
      .select('user_id, email')
      .eq('flash_alert_id', alertId);

    // Alert creator + participation flags
    const { data: alert } = await supabase
      .from('flash_alerts')
      .select('creator_id, creator_participates, bye_participates, players_needed, radius_km')
      .eq('id', alertId)
      .single();

    // Accepted participants ordered by response time (first-come = qualified)
    const { data: acceptedRows } = await supabase
      .from('flash_responses')
      .select('responder_id, created_at')
      .eq('flash_alert_id', alertId)
      .eq('status', 'accepted')
      .order('created_at', { ascending: true });
    const acceptedIds = new Set((acceptedRows ?? []).map((r: { responder_id: string }) => r.responder_id));

    const creatorPart = (alert as { creator_participates: boolean })?.creator_participates ?? true;
    const byePart = (alert as { bye_participates: boolean })?.bye_participates ?? false;
    setByeParticipates(byePart);
    setCreatorParticipates(creatorPart);

    // Only the first N accepted participants (by response time) are qualified —
    // the rest are on the waiting list and must NOT appear in the bracket
    const playersNeeded = (alert as { players_needed?: number })?.players_needed ?? 0;
    let slotCount = playersNeeded;
    if (creatorPart) slotCount -= 1;
    if (byePart) slotCount -= 1;
    if (slotCount < 0) slotCount = 0;

    // Build a set of participant user_ids for quick lookup
    const participantUserIds = new Set<string>();
    for (const r of partiRows ?? []) {
      if (r.user_id) participantUserIds.add(r.user_id);
    }

    // Fetch creator + participant locations to filter by broadcast radius
    const radiusKm = (alert as { radius_km?: number })?.radius_km ?? 5;
    const creatorId = (alert as { creator_id?: string })?.creator_id;
    const locationIds = new Set<string>();
    if (creatorId) locationIds.add(creatorId);
    participantUserIds.forEach((id) => locationIds.add(id));
    let userLocMap = new Map<string, { latitude: number | null; longitude: number | null }>();
    let creatorLoc: { latitude: number | null; longitude: number | null } | null = null;
    if (locationIds.size > 0) {
      const { data: locProfiles } = await supabase
        .from('profiles')
        .select('id, latitude, longitude')
        .in('id', Array.from(locationIds));
      (locProfiles as { id: string; latitude: number | null; longitude: number | null }[] | null)?.forEach((p) => {
        userLocMap.set(p.id, { latitude: p.latitude, longitude: p.longitude });
      });
      if (creatorId) creatorLoc = userLocMap.get(creatorId) ?? null;
    }
    const cLat = creatorLoc?.latitude ?? null;
    const cLng = creatorLoc?.longitude ?? null;
    // Filter participantUserIds to only those within radius
    const inRangeUserIds = new Set<string>();
    participantUserIds.forEach((id) => {
      const loc = userLocMap.get(id);
      if (cLat != null && cLng != null && loc?.latitude != null && loc?.longitude != null) {
        if (haversineKm(loc.latitude, loc.longitude, cLat, cLng) <= radiusKm) {
          inRangeUserIds.add(id);
        }
      } else {
        // Can't compute distance — keep them
        inRangeUserIds.add(id);
      }
    });

    const ids = new Set<string>();
    if (alert?.creator_id && creatorPart) ids.add(alert.creator_id);
    if (byePart) ids.add(BYE_ID);
    // Iterate accepted responses in created_at order (first-come = qualified)
    // and only include those who are also in tournament_participants
    let qualifiedSoFar = 0;
    for (const r of (acceptedRows ?? []) as { responder_id: string }[]) {
      if (qualifiedSoFar >= slotCount) break;
      if (r.responder_id && inRangeUserIds.has(r.responder_id)) {
        ids.add(r.responder_id);
        qualifiedSoFar++;
      }
    }

    // Build invite list for organizer management (only in-range participants, with qualified/accepted flags)
    const nm2 = nameMapRef.current;
    const invites = (partiRows ?? [])
      .filter((r: { email: string; user_id: string | null }) => {
        if (!r.user_id) return true; // keep email-only entries
        return inRangeUserIds.has(r.user_id);
      })
      .map((r: { email: string; user_id: string | null }) => {
      const profile = r.user_id ? nm2.get(r.user_id) : null;
      const isAccepted = !!r.user_id && acceptedIds.has(r.user_id);
      const isQualified = !!r.user_id && ids.has(r.user_id);
      return {
        email: r.email,
        userId: r.user_id,
        name: profile?.name ?? null,
        photo: profile?.photo ?? null,
        found: !!r.user_id,
        accepted: isAccepted,
        qualified: isQualified,
      };
    });
    setInviteList(invites);

    const nm = nameMapRef.current;
    const partList: LeaderboardEntry[] = [];
    for (const id of ids) {
      const p = nm.get(id);
      partList.push(p ?? { id, name: t('player.defaultName'), photo: '', wins: 0, losses: 0, skill: null, equipment: 'needs_board', style: 'casual' });
    }
    setParticipants(partList);
    setAcceptedCount(partList.length);
    setBracketLoading(false);
    void matchErr;
  }, []);

  useEffect(() => { loadTournamentAlerts(); }, [loadTournamentAlerts]);
  useEffect(() => { if (selectedAlertId) loadBracketData(selectedAlertId); }, [selectedAlertId, loadBracketData]);

  // Realtime: refresh bracket when tournament_matches or flash_responses change
  useEffect(() => {
    if (!supabase || !selectedAlertId) return;
    const channel = supabase
      .channel(`tournament_matches:${selectedAlertId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches', filter: `flash_alert_id=eq.${selectedAlertId}` }, () => {
        loadBracketData(selectedAlertId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'flash_responses', filter: `flash_alert_id=eq.${selectedAlertId}` }, () => {
        loadBracketData(selectedAlertId);
      })
      .subscribe();
    return () => { supabase?.removeChannel(channel); };
  }, [supabase, selectedAlertId, loadBracketData]);

  const toggleCreatorParticipates = async () => {
    if (!supabase || !selectedAlertId || hasBracket) return;
    const newValue = !creatorParticipates;
    setCreatorParticipates(newValue);
    const { error } = await supabase
      .from('flash_alerts')
      .update({ creator_participates: newValue })
      .eq('id', selectedAlertId);
    if (error) {
      setCreatorParticipates(!newValue);
      setDrawError(error.message);
      return;
    }
    await loadBracketData(selectedAlertId);
  };

  const addPlayer = async () => {
    const email = emailInput.trim();
    if (!email || !email.includes('@') || !supabase || !selectedAlertId) return;
    if (inviteList.some((p) => p.email.toLowerCase() === email.toLowerCase())) return;

    setLookingUp(true);
    setAddingError(null);

    let userId: string | null = null;
    let name: string | null = null;
    let photo: string | null = null;

    const { data } = await supabase.rpc('lookup_pips_user', { p_email: email });
    const row = (data as { user_id: string; name: string; photo: string }[] | null)?.[0];
    if (row) {
      userId = row.user_id;
      name = row.name;
      photo = row.photo;
    }

    const { error } = await supabase
      .from('tournament_participants')
      .insert({ flash_alert_id: selectedAlertId, email, user_id: userId });

    if (error) {
      setAddingError(error.message);
      setLookingUp(false);
      return;
    }

    setInviteList((prev) => [...prev, { email, userId, name, photo, found: !!userId, accepted: false, qualified: false }]);
    setEmailInput('');
    setLookingUp(false);
    await loadBracketData(selectedAlertId);
  };

  const removePlayer = async (email: string) => {
    if (!supabase || !selectedAlertId) return;
    setInviteList((prev) => prev.filter((p) => p.email !== email));
    const { error } = await supabase
      .from('tournament_participants')
      .delete()
      .eq('flash_alert_id', selectedAlertId)
      .eq('email', email);
    if (error) {
      setDrawError(error.message);
      await loadBracketData(selectedAlertId);
      return;
    }
    await loadBracketData(selectedAlertId);
  };

  const handleEmailKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addPlayer();
    }
  };

  const toggleBye = async () => {
    if (!supabase || !selectedAlertId || hasBracket) return;
    const newValue = !byeParticipates;
    setByeParticipates(newValue);
    const { error } = await supabase
      .from('flash_alerts')
      .update({ bye_participates: newValue })
      .eq('id', selectedAlertId);
    if (error) {
      setByeParticipates(!newValue);
      setDrawError(error.message);
      return;
    }
    await loadBracketData(selectedAlertId);
  };

  const handleDraw = async () => {
    if (!supabase || !selectedAlertId) return;
    setDrawing(true);
    setDrawError(null);
    const { error } = await supabase.rpc('create_tournament_bracket', { p_alert_id: selectedAlertId });
    if (error) {
      setDrawError(error.message);
      setDrawing(false);
      return;
    }
    // Force reload bracket data after draw
    await loadBracketData(selectedAlertId);
    setDrawing(false);
  };

  const [reportingMatchId, setReportingMatchId] = useState<string | null>(null);
  const [previewPlayer, setPreviewPlayer] = useState<LeaderboardEntry | null>(null);

  const handleReportResult = async (matchId: string, winnerId: string) => {
    if (!supabase || !selectedAlertId) return;
    setReportingMatchId(matchId);
    setDrawError(null);
    const { error } = await supabase.rpc('set_tournament_match_winner', {
      p_match_id: matchId,
      p_winner_id: winnerId,
    });
    setReportingMatchId(null);
    if (error) {
      setDrawError(error.message);
      return;
    }
    await loadBracketData(selectedAlertId);
  };

  const playerName = (id: string | null): string => {
    if (!id) return t('leaderboard.exempt');
    if (id === BYE_ID) return t('leaderboard.bye');
    return nameMap.get(id)?.name ?? t('player.defaultName');
  };
  const playerPhoto = (id: string | null): string => {
    if (!id) return '';
    if (id === BYE_ID) return '';
    return nameMap.get(id)?.photo ?? '';
  };
  const isByePlayer = (id: string | null): boolean => id === BYE_ID;

  const hasBracket = bracket.length > 0;
  const selectedAlert = tournamentAlerts.find((a) => a.id === selectedAlertId);
  const isOrganizer = selectedAlert?.isOrganizer ?? false;
  const maxRound = bracket.reduce((max, m) => Math.max(max, m.round), 0);
  const rounds = Array.from({ length: maxRound }, (_, i) => bracket.filter((m) => m.round === i + 1));

  // Total rounds is derived from round-1 match count (later rounds may not exist yet)
  const round1Count = bracket.filter((m) => m.round === 1).length;
  const totalRounds = round1Count > 1 ? Math.ceil(Math.log2(round1Count)) + 1 : maxRound;

  // Labels are relative to the final round (last round = Finale, etc.)
  const roundLabel = (round: number): string => {
    const fromEnd = totalRounds - round;
    if (fromEnd === 0) return t('leaderboard.final');
    if (fromEnd === 1) return t('leaderboard.semifinal');
    if (fromEnd === 2) return t('leaderboard.quarterfinal');
    if (fromEnd === 3) return t('leaderboard.eighth');
    if (fromEnd === 4) return t('leaderboard.sixteenth');
    return t('leaderboard.round', { round });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#f0f4f8]">
      {/* Header */}
      <div className="px-5 pt-12 pb-4 shrink-0">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-10 h-10 rounded-xl bg-surface-900 flex items-center justify-center card-shadow">
            <Medal className="text-white" size={20} strokeWidth={2.5} />
          </div>
          <h1 className="font-display text-2xl font-900 text-[#2c4a63]">{t('leaderboard.title')}</h1>
        </div>
        <p className="text-sm text-[#5a8fae]">{t('leaderboard.subtitleList')}</p>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-8">
        {selectedAlertId && selectedAlert ? (
          <div className="bg-white rounded-3xl border border-surface-200 p-4 space-y-4">
            {/* Back button + tournament title */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedAlertId(null)}
                className="w-9 h-9 rounded-xl bg-[#f0f4f8] border border-surface-200 flex items-center justify-center active:scale-90 transition-transform shrink-0"
              >
                <ArrowLeft size={18} className="text-[#2c4a63]" />
              </button>
              <div className="flex-1 min-w-0">
                <h2 className="font-display text-lg font-900 text-[#2c4a63] truncate">
                  {selectedAlert.tournamentName || t('leaderboard.untitledTournament')}
                </h2>
                {selectedAlert.game_time && (
                  <p className="text-xs text-[#5a8fae] truncate">{selectedAlert.game_time}</p>
                )}
              </div>
              {selectedAlert.isOrganizer ? (
                <span className="px-2.5 py-1 rounded-full bg-accent-yellow/15 border border-accent-yellow/30 text-[10px] font-bold text-accent-yellow uppercase tracking-wide shrink-0">
                  {t('leaderboard.organizerPrefix').trim()}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-brand-100 border border-brand-300 text-[10px] font-bold text-brand-600 uppercase tracking-wide shrink-0">
                  {t('leaderboard.invitedPrefix').trim()}
                </span>
              )}
            </div>

              {/* Player management — organizer only, before draw */}
              {isOrganizer && !hasBracket && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-surface-400">{t('leaderboard.managePlayers')}</p>
                    <span className="text-sm font-bold text-brand-600 tabular-nums">
                      {(inviteList.length + (creatorParticipates ? 1 : 0) + (byeParticipates ? 1 : 0)) > 1 ? t('common.playersMany', { count: inviteList.length + (creatorParticipates ? 1 : 0) + (byeParticipates ? 1 : 0) }) : t('common.playersOne', { count: inviteList.length + (creatorParticipates ? 1 : 0) + (byeParticipates ? 1 : 0) })}
                    </span>
                  </div>

                  {/* Add player by email */}
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400 pointer-events-none" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      onKeyDown={handleEmailKeyDown}
                      placeholder="email@exemple.com"
                      disabled={lookingUp}
                      className="w-full pl-11 pr-12 py-3 rounded-xl border border-surface-200 bg-[#f0f4f8] text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors disabled:opacity-50 placeholder:text-surface-400"
                    />
                    <button
                      onClick={addPlayer}
                      disabled={!emailInput.includes('@') || lookingUp}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-brand-500 flex items-center justify-center disabled:opacity-30 active:scale-90 transition-transform"
                    >
                      {lookingUp ? <Loader2 size={16} className="text-white animate-spin" /> : <UserPlus size={16} className="text-white" />}
                    </button>
                  </div>
                  {addingError && (
                    <p className="text-xs text-accent-coral">{addingError}</p>
                  )}

                  {/* Organizer participation toggle */}
                  <button
                    onClick={toggleCreatorParticipates}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors ${
                      creatorParticipates
                        ? 'bg-accent-yellow/10 border-accent-yellow/40'
                        : 'bg-[#f0f4f8] border-surface-200'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${creatorParticipates ? 'bg-accent-yellow' : 'bg-surface-200'}`}>
                      <Medal size={18} className={creatorParticipates ? 'text-white' : 'text-surface-400'} />
                    </div>
                    <div className="flex-1 text-left">
                      <p className={`text-sm font-semibold ${creatorParticipates ? 'text-[#2c4a63]' : 'text-surface-500'}`}>
                        {creatorParticipates ? t('leaderboard.iParticipate') : t('leaderboard.organizerOnly')}
                      </p>
                    </div>
                    <div className={`w-11 h-6 rounded-full transition-colors shrink-0 relative ${creatorParticipates ? 'bg-accent-yellow' : 'bg-surface-200'}`}>
                      <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${creatorParticipates ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
                    </div>
                  </button>

                  {/* Bye toggle */}
                  <button
                    onClick={toggleBye}
                    disabled={drawing}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors ${
                      byeParticipates
                        ? 'bg-brand-100 border-brand-300'
                        : 'bg-[#f0f4f8] border-surface-200'
                    } disabled:opacity-50`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${byeParticipates ? 'bg-brand-500' : 'bg-surface-200'}`}>
                      <UserX size={18} className={byeParticipates ? 'text-white' : 'text-surface-400'} />
                    </div>
                    <div className="flex-1 text-left">
                      <p className={`text-sm font-semibold ${byeParticipates ? 'text-[#2c4a63]' : 'text-surface-500'}`}>
                        {byeParticipates ? t('leaderboard.byeParticipates') : t('leaderboard.addBye')}
                      </p>
                      <p className="text-[10px] text-surface-400">{t('leaderboard.byeDesc')}</p>
                    </div>
                    <div className={`w-11 h-6 rounded-full transition-colors shrink-0 relative ${byeParticipates ? 'bg-brand-500' : 'bg-surface-200'}`}>
                      <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${byeParticipates ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
                    </div>
                  </button>

                  {/* Qualified players list */}
                  {(creatorParticipates || byeParticipates || inviteList.some((p) => p.qualified)) && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-accent-green">{t('leaderboard.qualified')}</p>
                      {creatorParticipates && (
                        <div className="flex items-center gap-3 p-2.5 rounded-xl border bg-accent-yellow/10 border-accent-yellow/30">
                          <div className="w-9 h-9 rounded-full bg-accent-yellow/30 flex items-center justify-center shrink-0">
                            <Crown size={16} className="text-accent-yellow" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-[#2c4a63] truncate">{t('leaderboard.youOrganizer')}</p>
                          </div>
                        </div>
                      )}
                      {byeParticipates && (
                        <div className="flex items-center gap-3 p-2.5 rounded-xl border bg-brand-100 border-brand-300">
                          <div className="w-9 h-9 rounded-full bg-brand-200 flex items-center justify-center shrink-0">
                            <UserX size={16} className="text-brand-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-[#2c4a63] truncate">{t('leaderboard.bye')}</p>
                            <p className="text-[10px] text-surface-400">{t('leaderboard.byeFictive')}</p>
                          </div>
                        </div>
                      )}
                      {inviteList.filter((p) => p.qualified).map((p) => (
                        <div
                          key={p.email}
                          className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                            p.found
                              ? 'bg-accent-green/5 border-accent-green/20'
                              : 'bg-[#f0f4f8] border-surface-200'
                          }`}
                        >
                          {p.found && p.photo ? (
                            <img src={p.photo} alt="" loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${p.found ? 'bg-accent-green/20' : 'bg-surface-200'}`}>
                              {p.found ? <Check size={16} className="text-accent-green" /> : <UserX size={16} className="text-surface-400" />}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            {p.found ? (
                              <>
                                <p className="text-sm font-semibold text-[#2c4a63] truncate">{p.name}</p>
                                <p className="text-[10px] text-surface-400 truncate">{p.email}</p>
                              </>
                            ) : (
                              <>
                                <p className="text-sm font-semibold text-surface-500 truncate">{p.email}</p>
                                <p className="text-[10px] text-surface-300">{t('leaderboard.notOnPips')}</p>
                              </>
                            )}
                          </div>
                          <button
                            onClick={() => removePlayer(p.email)}
                            className="w-7 h-7 rounded-lg bg-surface-100 flex items-center justify-center active:scale-90 transition-transform shrink-0"
                          >
                            <Trash2 size={14} className="text-surface-400" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Waiting list players */}
                  {inviteList.some((p) => !p.qualified) && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-surface-400">{t('leaderboard.waitingList')}</p>
                      {inviteList.filter((p) => !p.qualified).map((p) => (
                        <div
                          key={p.email}
                          className="flex items-center gap-3 p-2.5 rounded-xl border bg-surface-50 border-surface-200 opacity-60"
                        >
                          {p.found && p.photo ? (
                            <img src={p.photo} alt="" loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0 grayscale" />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-surface-200 flex items-center justify-center shrink-0">
                              <Clock size={16} className="text-surface-400" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            {p.found ? (
                              <>
                                <p className="text-sm font-semibold text-surface-500 truncate">{p.name}</p>
                                <p className="text-[10px] text-surface-400 truncate">{p.email}</p>
                              </>
                            ) : (
                              <>
                                <p className="text-sm font-semibold text-surface-400 truncate">{p.email}</p>
                                <p className="text-[10px] text-surface-300">{t('leaderboard.notOnPips')}</p>
                              </>
                            )}
                          </div>
                          <button
                            onClick={() => removePlayer(p.email)}
                            className="w-7 h-7 rounded-lg bg-surface-100 flex items-center justify-center active:scale-90 transition-transform shrink-0"
                          >
                            <Trash2 size={14} className="text-surface-400" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Participants count — all users, after draw */}
              {isOrganizer && hasBracket && (
                <div>
                  <p className="text-xs font-semibold text-surface-400 mb-2">
                    {t('leaderboard.participants', { count: participants.length })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {participants.map((p) => (
                      <div key={p.id} className="flex items-center gap-1.5 bg-[#f0f4f8] rounded-full pl-1 pr-3 py-1">
                        {p.photo ? (
                          <img src={p.photo} alt={p.name} loading="lazy" className="w-6 h-6 rounded-full object-cover" />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-surface-300 flex items-center justify-center text-white text-[10px] font-bold">
                            {p.name.charAt(0)}
                          </div>
                        )}
                        <span className="text-xs font-semibold text-[#2c4a63] max-w-[80px] truncate">{p.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Draw button — organizer only */}
              {isOrganizer && (
                hasBracket ? (
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-accent-green/10 text-accent-green text-sm font-semibold">
                    <Medal size={16} />
                    {t('leaderboard.drawDone')}
                  </div>
                ) : (
                  <>
                    <button
                      onClick={handleDraw}
                      disabled={drawing || acceptedCount < 2}
                      className="w-full py-3 rounded-2xl bg-brand-600 text-white font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-40 disabled:active:scale-100 card-shadow"
                    >
                      {drawing ? (
                        <><Loader2 size={20} className="animate-spin" /> {t('leaderboard.drawing')}</>
                      ) : (
                        <><Shuffle size={20} strokeWidth={2.5} /> {t('leaderboard.launchDraw', { count: acceptedCount, s: acceptedCount > 1 ? 's' : '' })}</>
                      )}
                    </button>
                    {acceptedCount < 2 && (
                      <p className="text-xs text-accent-coral text-center">
                        {acceptedCount === 0
                          ? t('leaderboard.waitingParticipants')
                          : t('leaderboard.needTwoPlayers')}
                      </p>
                    )}
                  </>
                )
              )}

              {/* Waiting message for invitees before draw */}
              {!isOrganizer && !hasBracket && (
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#f0f4f8] text-[#5a8fae] text-sm font-medium">
                  <Loader2 size={16} className="animate-spin" />
                  {t('leaderboard.waitingDraw')}
                  <span className="ml-auto text-xs font-bold text-brand-600 tabular-nums">{acceptedCount > 1 ? t('common.playersMany', { count: acceptedCount }) : t('common.playersOne', { count: acceptedCount })}</span>
                </div>
              )}

              {drawError && (
                <p className="text-xs text-accent-coral text-center">{drawError}</p>
              )}

              {/* Bracket display — all rounds */}
              {bracketLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="text-brand-600 animate-spin" size={24} />
                </div>
              ) : hasBracket ? (
                <div className="space-y-4">
                  {(() => {
                    const finalRound = rounds[rounds.length - 1] ?? [];
                    const finalMatch = finalRound.find((m) => m.winner_id && !isByePlayer(m.winner_id));
                    if (finalMatch?.winner_id) {
                      const champName = playerName(finalMatch.winner_id);
                      const champPhoto = playerPhoto(finalMatch.winner_id);
                      return (
                        <div className="rounded-2xl bg-gradient-to-br from-accent-yellow/20 to-accent-yellow/5 border border-accent-yellow/40 p-4 flex items-center gap-3">
                          {champPhoto ? (
                            <img src={champPhoto} alt="" className="w-12 h-12 rounded-full object-cover shrink-0 ring-2 ring-accent-yellow" />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-accent-yellow/30 flex items-center justify-center shrink-0 ring-2 ring-accent-yellow">
                              <Crown size={22} className="text-accent-yellow" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-accent-yellow uppercase tracking-wide">{t('leaderboard.champion')}</p>
                            <p className="font-display text-lg font-900 text-[#2c4a63] truncate">
                              {t('leaderboard.congrats', { name: champName })}
                            </p>
                            <p className="text-xs text-surface-500">{t('leaderboard.wonTournament', { name: champName })}</p>
                          </div>
                          <Medal size={28} className="text-accent-yellow shrink-0" strokeWidth={2.5} />
                        </div>
                      );
                    }
                    return null;
                  })()}
                  {rounds.map((roundMatches, roundIdx) => (
                    <div key={roundIdx} className="space-y-2">
                      <div className="flex items-center gap-1.5 pt-1">
                        <Swords size={16} className="text-brand-600" />
                        <h3 className="font-display font-900 text-[#2c4a63]">
                          {roundLabel(roundIdx + 1)}
                        </h3>
                      </div>
                      {roundMatches.map((m) => {
                        const p1Win = m.winner_id && m.winner_id === m.player1_id;
                        const p2Win = m.winner_id && m.winner_id === m.player2_id;
                        const isBye = !m.player2_id;
                        const hasByePlayer = isByePlayer(m.player1_id) || isByePlayer(m.player2_id);
                        const myMatch = m.player1_id === sessionUserId || m.player2_id === sessionUserId;
                        const canReport = myMatch && !m.winner_id && !isBye && !hasByePlayer;
                        const canCorrect = isOrganizer && m.winner_id && !isBye && !hasByePlayer;
                        const isReporting = reportingMatchId === m.id;
                        return (
                          <div key={m.id} className={`rounded-2xl border overflow-hidden ${myMatch ? 'border-brand-400 ring-2 ring-brand-200' : isBye ? 'border-surface-200' : 'border-surface-200'} ${myMatch ? 'card-shadow' : ''}`}>
                            {/* Player 1 */}
                            <div className={`flex items-center gap-3 px-3 py-2.5 ${p1Win ? 'bg-accent-green/15' : isByePlayer(m.player1_id) ? 'bg-surface-100' : 'bg-white'}`}>
                              {isByePlayer(m.player1_id) ? (
                                <div className="w-8 h-8 rounded-full bg-surface-200 flex items-center justify-center shrink-0">
                                  <span className="text-[10px] text-surface-400 font-bold">B</span>
                                </div>
                              ) : playerPhoto(m.player1_id) ? (
                                <img src={playerPhoto(m.player1_id)} alt="" loading="lazy" className="w-8 h-8 rounded-full object-cover shrink-0 cursor-pointer active:scale-90 transition-transform" onClick={() => { const e = nameMap.get(m.player1_id!); if (e) setPreviewPlayer(e); }} />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-surface-300 shrink-0" />
                              )}
                              <span className={`flex-1 text-sm font-semibold truncate ${p1Win ? 'text-accent-green' : isByePlayer(m.player1_id) ? 'text-surface-400 italic' : m.player1_id === sessionUserId ? 'text-brand-600' : 'text-[#2c4a63]'}`}>
                                {playerName(m.player1_id)}
                                {m.player1_id === sessionUserId && <span className="text-[10px] ml-1">(vous)</span>}
                              </span>
                              {p1Win && <Crown size={16} className="text-accent-yellow shrink-0" />}
                              {canReport && (
                                <button
                                  onClick={() => handleReportResult(m.id, m.player1_id!)}
                                  disabled={isReporting}
                                  className="px-2.5 py-1 rounded-lg bg-accent-green text-white text-xs font-bold active:scale-95 transition-transform disabled:opacity-50"
                                >
                                  {isReporting ? <Loader2 size={12} className="animate-spin" /> : t('leaderboard.won')}
                                </button>
                              )}
                              {canCorrect && !p1Win && (
                                <button
                                  onClick={() => handleReportResult(m.id, m.player1_id!)}
                                  disabled={isReporting}
                                  className="px-2.5 py-1 rounded-lg bg-accent-yellow/20 text-accent-yellow border border-accent-yellow/40 text-xs font-bold active:scale-95 transition-transform disabled:opacity-50 flex items-center gap-1"
                                >
                                  {isReporting ? <Loader2 size={12} className="animate-spin" /> : <><RotateCcw size={12} /> {t('leaderboard.correct')}</>}
                                </button>
                              )}
                            </div>
                            {/* Divider */}
                            <div className="h-px bg-surface-200" />
                            {/* Player 2 */}
                            <div className={`flex items-center gap-3 px-3 py-2.5 ${p2Win ? 'bg-accent-green/15' : isBye ? 'bg-surface-100' : isByePlayer(m.player2_id) ? 'bg-surface-100' : 'bg-white'}`}>
                              {m.player2_id ? (
                                isByePlayer(m.player2_id) ? (
                                  <div className="w-8 h-8 rounded-full bg-surface-200 flex items-center justify-center shrink-0">
                                    <span className="text-[10px] text-surface-400 font-bold">B</span>
                                  </div>
                                ) : playerPhoto(m.player2_id) ? (
                                  <img src={playerPhoto(m.player2_id)} alt="" loading="lazy" className="w-8 h-8 rounded-full object-cover shrink-0 cursor-pointer active:scale-90 transition-transform" onClick={() => { const e = nameMap.get(m.player2_id!); if (e) setPreviewPlayer(e); }} />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-surface-300 shrink-0" />
                                )
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-surface-200 flex items-center justify-center shrink-0">
                                  <span className="text-[10px] text-surface-400 font-bold">—</span>
                                </div>
                              )}
                              <span className={`flex-1 text-sm font-semibold truncate ${p2Win ? 'text-accent-green' : isBye ? 'text-surface-400 italic' : isByePlayer(m.player2_id) ? 'text-surface-400 italic' : m.player2_id === sessionUserId ? 'text-brand-600' : 'text-[#2c4a63]'}`}>
                                {playerName(m.player2_id)}
                                {m.player2_id === sessionUserId && <span className="text-[10px] ml-1">(vous)</span>}
                              </span>
                              {p2Win && <Crown size={16} className="text-accent-yellow shrink-0" />}
                              {canReport && (
                                <button
                                  onClick={() => handleReportResult(m.id, m.player2_id!)}
                                  disabled={isReporting}
                                  className="px-2.5 py-1 rounded-lg bg-accent-green text-white text-xs font-bold active:scale-95 transition-transform disabled:opacity-50"
                                >
                                  {isReporting ? <Loader2 size={12} className="animate-spin" /> : t('leaderboard.won')}
                                </button>
                              )}
                              {canCorrect && !p2Win && (
                                <button
                                  onClick={() => handleReportResult(m.id, m.player2_id!)}
                                  disabled={isReporting}
                                  className="px-2.5 py-1 rounded-lg bg-accent-yellow/20 text-accent-yellow border border-accent-yellow/40 text-xs font-bold active:scale-95 transition-transform disabled:opacity-50 flex items-center gap-1"
                                >
                                  {isReporting ? <Loader2 size={12} className="animate-spin" /> : <><RotateCcw size={12} /> {t('leaderboard.correct')}</>}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            {tournamentAlerts.length === 0 ? (
              <div className="bg-white rounded-3xl border border-surface-200 p-6 text-center">
                <div className="w-14 h-14 rounded-full bg-[#f0f4f8] flex items-center justify-center mx-auto mb-3">
                  <Medal className="text-surface-300" size={28} />
                </div>
                <p className="text-sm text-[#5a8fae]">
                  {t('leaderboard.noTournaments')}
                </p>
              </div>
            ) : (
              tournamentAlerts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelectedAlertId(a.id)}
                  className="w-full bg-white rounded-2xl border border-surface-200 p-4 flex items-center gap-3 active:scale-[0.98] transition-transform text-left card-shadow"
                >
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${a.hasBracket ? 'bg-accent-green/15' : 'bg-accent-yellow/15'}`}>
                    {a.hasBracket ? (
                      <Medal size={22} className="text-accent-green" strokeWidth={2.5} />
                    ) : (
                      <Dices size={22} className="text-accent-yellow" strokeWidth={2.5} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-900 text-[#2c4a63] truncate">
                      {a.tournamentName || a.message || t('leaderboard.untitledTournament')}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {a.isOrganizer ? (
                        <span className="text-[10px] font-bold text-accent-yellow uppercase tracking-wide">{t('leaderboard.organizerPrefix').trim()}</span>
                      ) : (
                        <span className="text-[10px] font-bold text-brand-600 uppercase tracking-wide">{t('leaderboard.invitedPrefix').trim()}</span>
                      )}
                      {a.game_time && (
                        <span className="text-xs text-[#5a8fae] flex items-center gap-1 truncate">
                          <Calendar size={11} />
                          {a.game_time}
                        </span>
                      )}
                    </div>
                  </div>
                  {a.hasBracket ? (
                    <span className="px-2 py-0.5 rounded-full bg-accent-green/10 text-[10px] font-bold text-accent-green shrink-0">
                      {t('leaderboard.drawDoneShort')}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-accent-yellow/10 text-[10px] font-bold text-accent-yellow shrink-0">
                      {t('leaderboard.pendingShort')}
                    </span>
                  )}
                  <ArrowLeft size={18} className="text-surface-300 rotate-180 shrink-0" />
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Player photo preview modal */}
      {previewPlayer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewPlayer(null)}
        >
          <div
            className="relative w-full max-w-sm rounded-3xl bg-[#243b52] border border-white/15 overflow-hidden card-shadow animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPreviewPlayer(null)}
              className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/40 backdrop-blur flex items-center justify-center active:scale-90 transition-transform"
            >
              <X size={20} className="text-white" />
            </button>

            <div className="relative aspect-square w-full overflow-hidden">
              {previewPlayer.photo ? (
                <img src={previewPlayer.photo} alt={previewPlayer.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-surface-300 flex items-center justify-center">
                  <span className="text-4xl font-black text-white/40">{previewPlayer.name.charAt(0)}</span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#243b52] via-transparent to-transparent" />
            </div>

            <div className="px-5 pb-5 pt-3 -mt-12 relative">
              <p className="font-display text-xl font-bold text-[#f8fbff] mb-3">{previewPlayer.name}</p>
              <div className="flex flex-wrap gap-2">
                <SkillBadge skill={previewPlayer.skill} />
                <EquipmentBadge equipment={previewPlayer.equipment} />
                <StyleBadge style={previewPlayer.style} />
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
