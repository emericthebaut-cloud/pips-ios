import { useTranslation } from 'react-i18next';
import { App as CapApp } from '@capacitor/app';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { FlashAlert, FlashAlertResponder, UserProfile, FlashResponseStatus, SkillLevel, EquipmentStatus, StylePreference, TournamentParticipantInfo } from '@/types';
import { MapPin, Clock, Users, X, Radio, Check, Loader2, UserCheck, MessageCircle, Trash2, UserPlus, UserMinus, Trophy, Mail, Dices } from 'lucide-react';
import { SkillBadge, EquipmentBadge, StyleBadge } from '@/components/Badges';

const isGroupGame = (gt: string) => gt === 'chouette' || gt === 'tournoi';
import { supabase } from '@/lib/supabase';
import { FlashBroadcastModal } from './FlashBroadcastModal';
import { formatDynamicFlashMessage, formatDynamicFlashTime } from '@/lib/formatFlashSchedule';

interface FlashTableProps {
  profile: UserProfile;
  sessionUserId: string;
  refreshTrigger?: number;
  onOpenChat: (alertId: string, conversationId?: string) => void;
  onSelectResponder: (alertId: string, responderId: string) => void;
  onNewResponse?: (info: { alertId: string; responderName: string; responderPhoto: string; count: number }) => void;
}


type FlashAlertRow = {
  id: string;
  creator_id: string;
  message: string;
  venue: string;
  game_time: string;
  players_needed: number;
  game_type: string;
  radius_km: number;
  created_at: string;
  scheduled_at: string | null;
  creator_participates: boolean | null;
  tournament_name: string | null;
};

type GroupConversationRow = {
  id: string;
  flash_alert_id: string | null;
};

type FlashResponseRow = {
  id: string;
  flash_alert_id: string;
  responder_id: string;
  status: string;
  created_at: string;
};

type ProfileRow = {
  id: string;
  name: string;
  photo: string;
  is_vip: boolean;
  skill: string;
  equipment: string;
  style: string;
  latitude: number | null;
  longitude: number | null;
};

type TournamentParticipantRow = {
  id: string;
  flash_alert_id: string;
  email: string;
  user_id: string | null;
};

function haversineKm(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getLocalDayKey(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export async function applySameDayAlertExclusivity(params: {
  sourceAlertId: string;
  actorId: string;
  validatedPlayerIds: string[];
}) {
  if (!supabase) return;
  const { sourceAlertId, actorId, validatedPlayerIds } = params;

  const { data: allAlerts } = await supabase
    .from('flash_alerts')
    .select('id, creator_id, game_type, scheduled_at, created_at');

  const rows = (allAlerts ?? []) as {
    id: string;
    creator_id: string;
    game_type: string;
    scheduled_at: string | null;
    created_at: string;
  }[];

  const sourceAlert = rows.find((a) => a.id === sourceAlertId);
  const sourceDayKey = getLocalDayKey(sourceAlert?.scheduled_at ?? sourceAlert?.created_at);
  if (!sourceDayKey) return;

  const sameDayAlerts = rows.filter(
    (a) =>
      (a.game_type === '1v1' || a.game_type === 'chouette') &&
      getLocalDayKey(a.scheduled_at ?? a.created_at) === sourceDayKey
  );

  const validatedIds = validatedPlayerIds.filter((id) => id !== actorId);
  if (validatedIds.length > 0) {
    const { error: rpcErr } = await supabase.rpc('cleanup_same_day_validated_creator_alerts', {
      p_source_alert_id: sourceAlertId,
      p_validated_player_ids: validatedIds,
    });
    if (rpcErr) {
      console.error('[Exclusivity Sens A RPC]', rpcErr);
    }
  }

  const otherSameDayAlertIds = sameDayAlerts
    .filter((a) => a.id !== sourceAlertId && a.creator_id !== actorId)
    .map((a) => a.id);

  if (otherSameDayAlertIds.length > 0) {
    await supabase
      .from('flash_responses')
      .update({ status: 'declined' })
      .eq('responder_id', actorId)
      .in('flash_alert_id', otherSameDayAlertIds);

    await supabase
      .from('flash_responses')
      .delete()
      .eq('responder_id', actorId)
      .in('flash_alert_id', otherSameDayAlertIds);

    await supabase
      .from('matches')
      .delete()
      .eq('user2_id', actorId)
      .eq('status', 'pending')
      .in('flash_alert_id', otherSameDayAlertIds);
  }
}


export function FlashTable({ profile, sessionUserId, onOpenChat, onSelectResponder, onNewResponse }: FlashTableProps) {
  const { t } = useTranslation();
  const [alerts, setAlerts] = useState<FlashAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [responding, setResponding] = useState<string | null>(null);
  const [broadcastSuccess, setBroadcastSuccess] = useState(false);
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [selectingResponder, setSelectingResponder] = useState<string | null>(null);
  const [deletingAlert, setDeletingAlert] = useState<string | null>(null);
  const [, setNowTick] = useState(() => Date.now());

  const [groupFormedAlert, setGroupFormedAlert] = useState<string | null>(null);
  const [groupFormedToast, setGroupFormedToast] = useState(false);
  const [selectedChouettePlayers, setSelectedChouettePlayers] = useState<Set<string>>(new Set());
  const [formingGroup, setFormingGroup] = useState(false);
  const [groupFormError, setGroupFormError] = useState<string | null>(null);
  const [groupConvByAlert, setGroupConvByAlert] = useState<Map<string, string>>(new Map());
  const [previewResponder, setPreviewResponder] = useState<{ alertId: string; gameType: string; responder: FlashAlertResponder } | null>(null);
  const [previewSender, setPreviewSender] = useState<FlashAlert | null>(null);
  const prevAcceptedCountRef = useRef<Map<string, number>>(new Map());
  const firstLoadDoneRef = useRef(false);
  const realtimeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const PROFILE_COLUMNS = 'id, name, photo, is_vip, skill, equipment, style, latitude, longitude';

  const loadAlerts = useCallback(async () => {
    if (!supabase) return;
    if (!firstLoadDoneRef.current) setLoading(true);

    const { data: alertRows } = await supabase
      .from('flash_alerts')
      .select('*')
      .order('created_at', { ascending: false });

    if (!alertRows || alertRows.length === 0) {
      setAlerts([]);
      firstLoadDoneRef.current = true;
      setLoading(false);
      return;
    }

    const creatorIds = (alertRows as FlashAlertRow[]).map((a) => a.creator_id);
    const alertIds = (alertRows as FlashAlertRow[]).map((a) => a.id);
    const tournoiAlertIds = (alertRows as FlashAlertRow[]).filter((a) => a.game_type === 'tournoi').map((a) => a.id);

    // Batch 1: all independent queries in parallel (group_conversations + tournament_participants moved here)
    const [responsesRes, matchesRes, groupConvRes, tpRes] = await Promise.all([
      supabase.from('flash_responses').select('*').in('flash_alert_id', alertIds),
      supabase.from('matches').select('flash_alert_id,user2_id,status,is_group_match').in('flash_alert_id', alertIds),
      supabase.from('group_conversations').select('id, flash_alert_id').in('flash_alert_id', alertIds),
      tournoiAlertIds.length > 0
        ? supabase.from('tournament_participants').select('*').in('flash_alert_id', tournoiAlertIds)
        : Promise.resolve({ data: [] as TournamentParticipantRow[] | null }),
    ]);

    let tournoiParticipantsByAlert = new Map<string, TournamentParticipantRow[]>();
    (tpRes.data as TournamentParticipantRow[] | null)?.forEach((tp) => {
      const arr = tournoiParticipantsByAlert.get(tp.flash_alert_id) ?? [];
      arr.push(tp);
      tournoiParticipantsByAlert.set(tp.flash_alert_id, arr);
    });

    const groupConvByAlert = new Map<string, string>();
    (groupConvRes.data as GroupConversationRow[] | null)?.forEach((g) => {
      if (g.flash_alert_id) groupConvByAlert.set(g.flash_alert_id, g.id);
    });
    setGroupConvByAlert(groupConvByAlert);
    const matchedByAlert = new Map<string, string>();
    const groupMatchedByAlert = new Map<string, Set<string>>();
    (matchesRes.data as { flash_alert_id: string; user2_id: string; status: string; is_group_match: boolean }[] | null)?.forEach((m) => {
      if (m.status === 'accepted' && m.flash_alert_id) {
        if (m.is_group_match) {
          if (!groupMatchedByAlert.has(m.flash_alert_id)) groupMatchedByAlert.set(m.flash_alert_id, new Set());
          groupMatchedByAlert.get(m.flash_alert_id)!.add(m.user2_id);
        } else {
          if (!matchedByAlert.has(m.flash_alert_id)) {
            matchedByAlert.set(m.flash_alert_id, m.user2_id);
          }
        }
      }
    });

    const responsesByAlert = new Map<string, FlashResponseRow[]>();
    (responsesRes.data as FlashResponseRow[] | null)?.forEach((r) => {
      const arr = responsesByAlert.get(r.flash_alert_id) ?? [];
      arr.push(r);
      responsesByAlert.set(r.flash_alert_id, arr);
    });
    const acceptedResponderIds = new Set<string>();
    (responsesRes.data as FlashResponseRow[] | null)?.forEach((r) => {
      if (r.status === 'accepted') acceptedResponderIds.add(r.responder_id);
    });

    // Collect all user IDs we need profiles for: creators + accepted responders + tournament participant user_ids
    const tpUserIds = new Set<string>();
    tournoiParticipantsByAlert.forEach((arr) => arr.forEach((tp) => { if (tp.user_id) tpUserIds.add(tp.user_id); }));
    const allProfileIds = new Set<string>([...creatorIds, ...acceptedResponderIds, ...tpUserIds]);

    // Single profile fetch for all needed users (was 3 separate queries)
    const profileMap = new Map<string, ProfileRow>();
    const responderProfiles = new Map<string, ProfileRow>();
    const tpProfileMap = new Map<string, ProfileRow>();
    if (allProfileIds.size > 0) {
      const { data: allProfiles } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .in('id', Array.from(allProfileIds));
      (allProfiles as ProfileRow[] | null)?.forEach((p) => {
        profileMap.set(p.id, p);
        if (acceptedResponderIds.has(p.id)) responderProfiles.set(p.id, p);
        if (tpUserIds.has(p.id)) tpProfileMap.set(p.id, p);
      });
    }

    const now = Date.now();

    // Auto-expire 1v1 and chouette alerts past their scheduled time with no match/group formed
    const expiredIds = (alertRows as FlashAlertRow[])
      .filter((a) => {
        if (a.game_type !== '1v1' && a.game_type !== 'chouette') return false;
        if (a.game_type === '1v1' && matchedByAlert.has(a.id)) return false;
        if (a.game_type === 'chouette' && groupConvByAlert.has(a.id)) return false;
        if (!a.scheduled_at) return false;
        return now > new Date(a.scheduled_at).getTime();
      })
      .map((a) => a.id);

    if (expiredIds.length > 0) {
      await supabase.from('group_conversation_participants').delete().in('group_conversation_id',
        (groupConvRes.data as GroupConversationRow[] | null)
          ?.filter((g) => g.flash_alert_id && expiredIds.includes(g.flash_alert_id))
          .map((g) => g.id) ?? []);
      await supabase.from('group_conversations').delete().in('flash_alert_id', expiredIds);
      await supabase.from('flash_responses').delete().in('flash_alert_id', expiredIds);
      await supabase.from('matches').delete().in('flash_alert_id', expiredIds).eq('status', 'pending');
      await supabase.from('flash_alerts').delete().in('id', expiredIds);
    }

    const built: FlashAlert[] = (alertRows as FlashAlertRow[])
      .filter((a) => !expiredIds.includes(a.id))
      .map((a) => {
      const creatorProfile = profileMap.get(a.creator_id);
      const responses = responsesByAlert.get(a.id) ?? [];
      const acceptedCount = responses.filter((r) => r.status === 'accepted').length;
      const myResponse = responses.find((r) => r.responder_id === sessionUserId);
      const minutesAgo = Math.floor((now - new Date(a.created_at).getTime()) / 60000);

      const acceptedResponders: FlashAlertResponder[] = responses
        .filter((r) => r.status === 'accepted')
        .map((r) => {
          const respProfile = responderProfiles.get(r.responder_id);
          return {
            responderId: r.responder_id,
            name: respProfile?.name ?? t('player.defaultName'),
            photo: respProfile?.photo ?? '',
            isVip: respProfile?.is_vip ?? false,
            skill: (respProfile?.skill ?? null) as SkillLevel | null,
            equipment: (respProfile?.equipment ?? 'has_board') as EquipmentStatus,
            style: (respProfile?.style ?? 'casual') as StylePreference,
            matchId: '',
          };
        });

      const declinedIds = responses.filter((r) => r.status === 'declined').map((r) => r.responder_id);

      // Build tournament participant info
      let tournamentParticipants: TournamentParticipantInfo[] | undefined;
      if (a.game_type === 'tournoi') {
        const tpRows = tournoiParticipantsByAlert.get(a.id) ?? [];
        const cLat = creatorProfile?.latitude;
        const cLng = creatorProfile?.longitude;
        const radius = a.radius_km ?? 5;
        // Filter out participants who are beyond the broadcast radius
        const inRangeTpRows = tpRows.filter((tp) => {
          if (!tp.user_id) return true; // keep email-only entries (no location)
          const prof = tpProfileMap.get(tp.user_id);
          if (prof?.latitude != null && prof?.longitude != null && cLat != null && cLng != null) {
            return haversineKm(prof.latitude, prof.longitude, cLat, cLng) <= radius;
          }
          return true; // if we can't compute distance, keep them
        });
        // Map responder_id -> response created_at for ordering by acceptance time
        const responseTimeByUserId = new Map<string, string>();
        responses.forEach((r) => {
          if (r.status === 'accepted') responseTimeByUserId.set(r.responder_id, r.created_at);
        });
        tournamentParticipants = inRangeTpRows.map((tp) => {
          const prof = tp.user_id ? tpProfileMap.get(tp.user_id) : null;
          return {
            email: tp.email,
            userId: tp.user_id,
            name: prof?.name ?? null,
            photo: prof?.photo ?? null,
            found: !!tp.user_id,
            acceptedAt: tp.user_id ? responseTimeByUserId.get(tp.user_id) ?? null : null,
          };
        });
        // Sort: accepted (by response time ascending) first, then pending, then declined
        const declinedSet = new Set(declinedIds);
        tournamentParticipants.sort((a, b) => {
          const aAccepted = a.acceptedAt;
          const bAccepted = b.acceptedAt;
          const aDeclined = a.userId ? declinedSet.has(a.userId) : false;
          const bDeclined = b.userId ? declinedSet.has(b.userId) : false;
          if (aAccepted && bAccepted) return aAccepted.localeCompare(bAccepted);
          if (aAccepted) return -1;
          if (bAccepted) return 1;
          if (aDeclined && !bDeclined) return 1;
          if (!aDeclined && bDeclined) return -1;
          return 0;
        });
      }

      return {
        id: a.id,
        playerId: a.creator_id,
        playerName: creatorProfile?.name ?? t('player.defaultName'),
        playerPhoto: creatorProfile?.photo ?? '',
        isVip: creatorProfile?.is_vip ?? false,
        skill: (creatorProfile?.skill ?? null) as SkillLevel | null,
        equipment: (creatorProfile?.equipment ?? 'has_board') as EquipmentStatus,
        style: (creatorProfile?.style ?? 'casual') as StylePreference,
        message: formatDynamicFlashMessage({ gameType: a.game_type, scheduledAt: a.scheduled_at, playersNeeded: a.players_needed, fallbackMessage: a.message }),
        venue: a.venue,
        time: formatDynamicFlashTime(a.scheduled_at, a.game_time),
        scheduledAt: a.scheduled_at,
        minutesAgo,
        responses: responses.length,
        playersNeeded: a.players_needed,
        acceptedCount,
        myResponseStatus: (myResponse?.status as FlashResponseStatus) ?? null,
        isCreator: a.creator_id === sessionUserId,
        gameType: a.game_type,
        creatorParticipates: a.creator_participates ?? true,
        tournamentName: a.tournament_name ?? null,
        radiusKm: a.radius_km ?? 5,
        distanceKm: (() => {
          const myLat = profile.latitude;
          const myLng = profile.longitude;
          const cLat = creatorProfile?.latitude;
          const cLng = creatorProfile?.longitude;
          if (myLat != null && myLng != null && cLat != null && cLng != null) {
            return haversineKm(myLat, myLng, cLat, cLng);
          }
          return null;
        })(),
        acceptedResponders,
        matchedResponderId: matchedByAlert.get(a.id) ?? null,
        tournamentParticipants,
        tournamentDeclinedIds: declinedIds,
      };
    });

    const visible = built.filter((a) => {
      // Tournoi: only visible to creator and invited participants
      if (a.gameType === 'tournoi') {
        if (a.isCreator) return true;
        const isInvited = a.tournamentParticipants?.some((tp) => tp.userId === sessionUserId);
        if (!isInvited) return false;
        if (a.myResponseStatus === 'declined') return false;
        if (a.distanceKm != null && a.distanceKm > a.radiusKm) return false;
        return true;
      }
      if (a.myResponseStatus === 'declined' && !a.isCreator) return false;
      // Distance filter: hide alerts beyond the creator's radius (only if we have both positions)
      if (!a.isCreator && a.distanceKm != null && a.distanceKm > a.radiusKm) return false;
      if (groupConvByAlert.has(a.id)) {
        if (isGroupGame(a.gameType)) {
          // Group formed — hide from everyone; conversation is in Chats tab
          return false;
        }
        if (a.isCreator) return true;
        return false;
      }
      return true;
    });

    // Clean up groupFormedAlert if the alert is gone
    if (groupFormedAlert && !visible.some((a) => a.id === groupFormedAlert) && !built.some((a) => a.id === groupFormedAlert)) {
      setGroupFormedAlert(null);
    }

    const sorted = [...visible].sort((a, b) => {
      if (a.isCreator && !b.isCreator) return -1;
      if (!a.isCreator && b.isCreator) return 1;
      return 0;
    });

    setAlerts(sorted);
    firstLoadDoneRef.current = true;
    setLoading(false);

    // Detect new accepted responses on the user's own alerts and notify parent
    const prevCounts = prevAcceptedCountRef.current;
    const isFirstLoad = prevCounts.size === 0;
    const newCounts = new Map<string, number>();
    for (const a of visible) {
      if (a.isCreator) {
        newCounts.set(a.id, a.acceptedCount);
        if (!isFirstLoad && prevCounts.has(a.id) && a.acceptedCount > (prevCounts.get(a.id) ?? 0)) {
          const responders = a.acceptedResponders ?? [];
          const latestResponder = responders[responders.length - 1];
          if (latestResponder && onNewResponse) {
            onNewResponse({
              alertId: a.id,
              responderName: latestResponder.name,
              responderPhoto: latestResponder.photo,
              count: a.acceptedCount,
            });
          }
        }
      }
    }
    prevAcceptedCountRef.current = newCounts;
  }, [sessionUserId, profile.latitude, profile.longitude, t]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    const handleForceRefresh = () => {
      setNowTick(Date.now());
      void loadAlerts();
    };
    window.addEventListener('pips:refresh-flash-alerts', handleForceRefresh);
    return () => window.removeEventListener('pips:refresh-flash-alerts', handleForceRefresh);
  }, [loadAlerts]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    const onVis = () => {
      if (!document.hidden) {
        setNowTick(Date.now());
        void loadAlerts();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    let appStateHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        setNowTick(Date.now());
        void loadAlerts();
      }
    }).then((handle) => {
      appStateHandle = handle;
    }).catch(() => {});
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      if (appStateHandle) {
        void appStateHandle.remove();
      }
    };
  }, [loadAlerts]);

  useEffect(() => {
    if (!supabase) return;
    const debouncedLoad = () => {
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      realtimeDebounceRef.current = setTimeout(() => {
        realtimeDebounceRef.current = null;
        loadAlerts();
      }, 500);
    };
    const channel = supabase
      .channel('flash-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'flash_alerts' }, debouncedLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'flash_responses' }, debouncedLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, debouncedLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_conversations' }, debouncedLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_participants' }, debouncedLoad)
      .subscribe();
    return () => {
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      if (supabase) supabase.removeChannel(channel);
    };
  }, [loadAlerts]);

  const handleBroadcastComplete = () => {
    setShowBroadcast(false);
    setBroadcastSuccess(true);
    setTimeout(() => setBroadcastSuccess(false), 4000);
    loadAlerts();
  };

  const handleRespond = async (alertId: string, status: FlashResponseStatus) => {
    if (!supabase) return;
    setResponding(alertId);

    const { data: existing } = await supabase
      .from('flash_responses')
      .select('*')
      .eq('flash_alert_id', alertId)
      .eq('responder_id', sessionUserId)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('flash_responses')
        .update({ status })
        .eq('id', (existing as FlashResponseRow).id);
    } else {
      await supabase.from('flash_responses').insert({
        flash_alert_id: alertId,
        responder_id: sessionUserId,
        status,
      });
    }

    // For 1v1: no match is created on accept — the creator picks a responder later.
    // Matches are only created when the creator selects a responder via handleSelectResponder.

    setResponding(null);
    loadAlerts();
  };

  const handlePassResponder = async (alertId: string, responderId: string) => {
    if (!supabase) return;
    setSelectingResponder(responderId);
    // Mark the responder's flash response as declined so they see "Refusé"
    const { data: existing } = await supabase
      .from('flash_responses')
      .select('id')
      .eq('flash_alert_id', alertId)
      .eq('responder_id', responderId)
      .maybeSingle();
    if (existing) {
      await supabase.from('flash_responses').update({ status: 'declined' }).eq('id', (existing as { id: string }).id);
    }
    // Delete any pending match created by the responder's acceptance
    await supabase
      .from('matches')
      .delete()
      .eq('flash_alert_id', alertId)
      .eq('user2_id', responderId)
      .eq('status', 'pending');
    setSelectingResponder(null);
    setPreviewResponder(null);
    loadAlerts();
  };

  const handleDeleteAlert = async (alertId: string) => {
    if (!supabase) return;
    setDeletingAlert(alertId);
    // Clean up any pending matches linked to this alert (1v1 responders who had accepted)
    await supabase
      .from('matches')
      .delete()
      .eq('flash_alert_id', alertId)
      .eq('status', 'pending');
    await supabase.from('flash_alerts').delete().eq('id', alertId);
    setDeletingAlert(null);
    loadAlerts();
  };

  const toggleChouettePlayer = (responderId: string) => {
    setSelectedChouettePlayers((prev) => {
      const next = new Set(prev);
      if (next.has(responderId)) next.delete(responderId);
      else next.add(responderId);
      return next;
    });
  };

  const handleFormChouetteGroup = async (alertId: string) => {
    if (!supabase || selectedChouettePlayers.size === 0) return;
    setFormingGroup(true);
    setGroupFormError(null);
    const playerIds = Array.from(selectedChouettePlayers);
    const { data: groupId, error } = await supabase.rpc('create_chouette_group', {
      p_alert_id: alertId,
      p_player_ids: playerIds,
    });
    setFormingGroup(false);
    if (error || !groupId) {
      setGroupFormError(error?.message ?? t('flash.groupCreateError'));
      return;
    }
    const senderName = profile?.name || 'Un joueur';
    const targetAlert = alerts.find((a) => a.id === alertId);
    const pushBody = targetAlert?.venue
      ? `${senderName} a validé votre participation pour une partie à ${targetAlert.venue}`
      : `${senderName} a validé votre participation à la partie`;
    for (const pid of playerIds) {
      const pushUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push-notification?user_id=${encodeURIComponent(pid)}&title=${encodeURIComponent('Pips')}&body=${encodeURIComponent(pushBody)}&secret=pips-push-webhook-2026-secure&type=flash`;
      fetch(pushUrl, { method: 'GET' })
        .then((res) => res.text())
        .then((txt) => { console.log('[Push validation chouette response]:', txt); })
        .catch((err) => console.error('[Push validation chouette error]:', err));
    }

    setSelectedChouettePlayers(new Set());
    setGroupFormedAlert(alertId);
    setGroupFormedToast(true);
    setTimeout(() => setGroupFormedToast(false), 5000);
    setExpandedAlertId(null);
      await applySameDayAlertExclusivity({
        sourceAlertId: alertId,
        actorId: sessionUserId,
        validatedPlayerIds: playerIds,
      });
    loadAlerts();
    onOpenChat(alertId, groupId);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Header */}
      <div className="px-5 pt-16 pb-4">
        <div className="flex items-center gap-3 mb-1">
          <h1 className="font-display text-2xl font-bold text-surface-900">Trouver une partie</h1>
          <div className="flex items-center gap-1.5 text-accent-yellow text-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-accent-yellow animate-pulse" />
            {alerts.length} en ligne
          </div>
        </div>
        <p className="text-[#1e3a5f]/70 text-sm">Alertes instantanées de joueurs qui cherchent une partie là maintenant.</p>
      </div>

      {/* Success toast */}
      {broadcastSuccess && (
        <div className="mx-5 mb-3 px-4 py-3 rounded-2xl bg-accent-green/20 border border-accent-green/40 flex items-center gap-2 animate-slide-up">
          <Check size={18} className="text-accent-green shrink-0" />
          <p className="text-sm text-accent-green font-medium">Alerte diffusée ! Les joueurs à proximité ont été notifiés.</p>
        </div>
      )}

      {/* Group formed toast */}
      {groupFormedToast && groupFormedAlert && (
        <div className="mx-5 mb-3 px-4 py-3 rounded-2xl bg-accent-green/20 border border-accent-green/40 flex items-center gap-2 animate-slide-up">
          <MessageCircle size={18} className="text-accent-green shrink-0" />
          <p className="text-sm text-accent-green font-medium flex-1">Groupe formé ! La conversation est disponible dans vos Messages.</p>
          <button
            onClick={() => onOpenChat(groupFormedAlert, groupConvByAlert.get(groupFormedAlert ?? '') ?? undefined)}
            className="px-3 py-1.5 rounded-lg bg-accent-green text-white text-xs font-bold active:scale-95 transition-transform shrink-0"
          >
            Ouvrir
          </button>
        </div>
      )}

      {/* Group form error */}
      {groupFormError && (
        <div className="mx-5 mb-3 px-4 py-3 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center gap-2 animate-slide-up">
          <p className="text-sm text-red-400 font-medium">{groupFormError}</p>
        </div>
      )}

      {/* Broadcast button */}
      <div className="px-5 mb-4">
        <button
          onClick={() => setShowBroadcast(true)}
          style={{ backgroundColor: "#EA9401" }}
          className="relative w-full py-5 px-5 rounded-2xl text-white font-bold flex items-center justify-center active:scale-95 transition-transform card-shadow"
        >
          <img src="/bonhomme_detoure.png" alt="" className="absolute left-[11%] top-1/2 -translate-y-1/2 w-12 h-12 object-contain shrink-0 scale-150 origin-center pointer-events-none" />
          <span>{t('flash.createGame')}</span>
        </button>
      </div>

      {/* Alert feed */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-4 space-y-3 min-h-0">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="text-accent-yellow animate-spin" size={32} />
            <p className="text-[#1e3a5f]/60 text-sm mt-3">{t('flash.loadingAlerts')}</p>
          </div>
        ) : alerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-full bg-[#1e3a5f]/10 flex items-center justify-center mb-4">
              <Radio className="text-[#1e3a5f]/40" size={28} />
            </div>
            <p className="text-[#1e3a5f] font-semibold">{t('flash.noAlerts')}</p>
            <p className="text-sm text-[#1e3a5f]/60 mt-1">{t('flash.noAlertsDesc')}</p>
          </div>
        ) : (
          alerts.map((alert) => {
            const creatorSlot = alert.gameType === 'tournoi' && alert.creatorParticipates !== false ? 1 : alert.isCreator ? 1 : 0;
            const playerSlots = alert.gameType === 'tournoi' ? alert.playersNeeded - creatorSlot : alert.playersNeeded;
            const qualifiedCount = alert.gameType === 'tournoi'
              ? Math.min(
                  alert.tournamentParticipants?.filter((tp) =>
                    alert.acceptedResponders?.some((r) => r.responderId === tp.userId)
                  ).length ?? 0,
                  playerSlots
                )
              : alert.acceptedCount;
            const totalAccepted = qualifiedCount + creatorSlot;
            const isFull = totalAccepted >= alert.playersNeeded;
            const myAccepted = alert.myResponseStatus === 'accepted';
            const myDeclined = alert.myResponseStatus === 'declined';

            return (
              <div
                key={alert.id}
                className={`rounded-2xl border animate-slide-up relative overflow-hidden card-shadow ${alert.isCreator ? 'creator-alert-card p-4' : 'recipient-alert-card flex flex-row items-stretch min-h-[205px]'}`}
              >
                {!alert.isCreator && (
                  <button
                    type="button"
                    onClick={() => setPreviewSender(alert)}
                    className="w-1/2 shrink-0 relative overflow-hidden active:opacity-95 transition-opacity text-left"
                  >
                    <img
                      src={alert.playerPhoto}
                      alt={alert.playerName}
                      loading="lazy"
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-2.5 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex flex-col items-start gap-1">
                      <p className="font-bold text-sm text-white leading-tight truncate max-w-full">{alert.playerName}</p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 text-[11px] font-semibold text-white">
                        <MapPin size={10} className="shrink-0" />
                        {alert.distanceKm != null ? `${alert.distanceKm < 1 ? '<1' : Math.round(alert.distanceKm)} km` : `${alert.radiusKm} km`}
                      </span>
                    </div>
                  </button>
                )}

                <div className={alert.isCreator ? '' : 'w-1/2 min-w-0 p-3 flex flex-col justify-between gap-2'}>
                {alert.isCreator ? (
                  <div className="flex items-start gap-3 mb-3">
                    <button onClick={() => setPreviewSender(alert)} className="shrink-0 active:scale-90 transition-transform">
                      <img src={alert.playerPhoto} alt={alert.playerName} loading="lazy" className="w-12 h-12 rounded-full object-cover ring-2 ring-white" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-[#f8fbff] truncate">{alert.playerName}</p>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-[#f8fbff] mt-0.5">
                        <Clock size={12} className="shrink-0" />
                        <span className="truncate">
                          {alert.minutesAgo === 0 ? t('common.now') : alert.minutesAgo < 60 ? t('flash.minutesAgo', { minutes: alert.minutesAgo }) : t('flash.hoursAgo', { hours: Math.floor(alert.minutesAgo / 60) })}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleDeleteAlert(alert.id)}
                        disabled={deletingAlert === alert.id}
                        className="w-8 h-8 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
                      >
                        {deletingAlert === alert.id ? (
                          <Loader2 size={14} className="text-red-400 animate-spin" />
                        ) : (
                          <Trash2 size={14} className="text-red-400" />
                        )}
                      </button>
                      <div className="flex items-center gap-1 rounded-full bg-accent-flash/15 border border-accent-flash/30 px-2.5 py-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent-flash animate-pulse" />
                        <span className="text-[10px] font-bold text-accent-flash uppercase tracking-wider">{t('flash.live')}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 text-[10px] text-[#f8fbff]/85 whitespace-nowrap">
                      <Clock size={10} className="shrink-0" />
                      <span className="whitespace-nowrap">
                        {alert.minutesAgo === 0 ? t('common.now') : alert.minutesAgo < 60 ? t('flash.minutesAgo', { minutes: alert.minutesAgo }) : t('flash.hoursAgo', { hours: Math.floor(alert.minutesAgo / 60) })}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 rounded-full bg-accent-flash/15 border border-accent-flash/30 px-2 py-0.5 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent-flash animate-pulse" />
                      <span className="text-[9px] font-bold text-accent-flash uppercase tracking-wider whitespace-nowrap">{t('flash.live')}</span>
                    </div>
                  </div>
                )}

                {/* Game info banner */}
                <div className={`rounded-xl bg-accent-flash/10 border border-accent-flash/25 ${alert.isCreator ? 'mb-3 px-4 py-3' : 'px-2.5 py-2'}`}>
                  {alert.gameType === 'tournoi' && alert.tournamentName ? (
                    <p className={`font-bold text-accent-flash leading-snug mb-0.5 ${alert.isCreator ? 'text-base' : 'text-xs truncate'}`}>{alert.tournamentName}</p>
                  ) : null}
                  <p className={`font-bold text-[#f8fbff] leading-snug ${alert.isCreator ? 'text-base' : 'text-xs line-clamp-2'}`}>{formatDynamicFlashMessage({ gameType: alert.gameType, scheduledAt: alert.scheduledAt, playersNeeded: alert.playersNeeded, fallbackMessage: alert.message })}</p>
                </div>

                <div className={`flex flex-wrap items-center gap-1.5 text-xs text-[#f8fbff] ${alert.isCreator ? 'gap-3 mb-3' : ''}`}>
                  {alert.venue && (
                    <span className="flex items-center gap-1 min-w-0">
                      <MapPin size={12} className="text-accent-cyan shrink-0" />
                      <span className="truncate">{alert.venue}</span>
                    </span>
                  )}
                  {alert.isCreator && (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30">
                      <MapPin size={10} className="text-accent-cyan" />
                      {alert.distanceKm != null ? `${alert.distanceKm < 1 ? '<1' : Math.round(alert.distanceKm)} km` : `${alert.radiusKm} km`}
                    </span>
                  )}
                </div>

                <div className={`flex ${alert.isCreator ? 'items-center justify-between' : 'flex-col items-stretch gap-1.5'}`}>
                  <div className={`flex items-center gap-1.5 text-[#f8fbff] ${alert.isCreator ? 'text-sm' : 'text-xs'}`}>
                    {alert.gameType === 'tournoi' && !alert.isCreator && !myAccepted && !myDeclined ? (
                      <span className="font-bold text-[#f8fbff] leading-tight">{t('flash.participateTournament')}</span>
                    ) : (
                      <>
                        <Users size={alert.isCreator ? 16 : 13} className="text-accent-pink shrink-0" />
                        <span className="truncate">
                          {alert.gameType === 'tournoi' && alert.tournamentParticipants
                            ? t('flash.qualified', { accepted: totalAccepted, needed: alert.playersNeeded })
                            : isGroupGame(alert.gameType)
                              ? (alert.acceptedCount > 1
                                  ? t('flash.interestedPlayers', { count: alert.acceptedCount })
                                  : t('flash.interestedPlayersOne', { count: alert.acceptedCount }))
                              : alert.acceptedCount > 1
                                  ? t('flash.interestedPlayers', { count: alert.acceptedCount })
                                  : t('flash.interestedPlayersOne', { count: alert.acceptedCount })
                          }
                        </span>
                      </>
                    )}
                  </div>

                  {alert.gameType === 'tournoi' && alert.isCreator ? (
                    <button
                      onClick={() => setExpandedAlertId(expandedAlertId === alert.id ? null : alert.id)}
                      className="px-4 py-2 rounded-xl bg-accent-yellow text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                    >
                      <Trophy size={14} />
                      {t('flash.follow', { accepted: totalAccepted, needed: alert.playersNeeded })}
                    </button>
                  ) : alert.gameType === 'tournoi' && !alert.isCreator ? (
                    myAccepted ? (
                      <div className="flex gap-2">
                        <span className="px-4 py-2 rounded-xl bg-accent-green/20 text-accent-green font-bold text-sm flex items-center gap-1.5">
                          <Check size={14} />
                          {t('flash.participate')}
                        </span>
                        <button
                          onClick={() => handleRespond(alert.id, 'declined')}
                          disabled={responding === alert.id}
                          className="px-3 py-2 rounded-xl bg-accent-coral/20 text-accent-coral font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 border border-accent-coral/30 disabled:opacity-50"
                        >
                          {responding === alert.id ? <Loader2 size={14} className="animate-spin" /> : <><X size={14} /> {t('flash.withdraw')}</>}
                        </button>
                      </div>
                    ) : myDeclined ? (
                      <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                        <X size={14} />
                        {t('flash.refused')}
                      </span>
                    ) : responding === alert.id ? (
                      <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                        <Loader2 size={14} className="animate-spin" />
                        {t('flash.sending')}
                      </span>
                    ) : (
                      <div className="flex gap-2 items-center">
                        <button
                          onClick={() => handleRespond(alert.id, 'declined')}
                          className="w-10 h-10 rounded-xl bg-white/10 text-[#f8fbff] active:scale-90 transition-transform flex items-center justify-center border border-white/15"
                        >
                          <X size={18} />
                        </button>
                        <button
                          onClick={() => handleRespond(alert.id, 'accepted')}
                          className="px-4 py-2 rounded-xl bg-accent-yellow text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                        >
                          <Trophy size={14} />
                          {t('flash.participate')}
                        </button>
                      </div>
                    )
                  ) : alert.isCreator ? (
                    isGroupGame(alert.gameType) ? (
                      groupConvByAlert.has(alert.id) ? (
                        <button
                          onClick={() => onOpenChat(alert.id, groupConvByAlert.get(alert.id))}
                          className="px-4 py-2 rounded-xl bg-accent-green text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                        >
                          <MessageCircle size={14} />
                          {t('flash.discuss')}
                        </button>
                      ) : alert.acceptedResponders && alert.acceptedResponders.length > 0 ? (
                        <button
                          onClick={() => setExpandedAlertId(expandedAlertId === alert.id ? null : alert.id)}
                          className="px-4 py-2 rounded-xl bg-accent-yellow text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                        >
                          <UserCheck size={14} />
                          {t('flash.choose', { count: alert.acceptedResponders.length })}
                        </button>
                      ) : (
                        <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                          <Radio size={14} />
                          {t('flash.waiting')}
                        </span>
                      )
                    ) : alert.acceptedResponders && alert.acceptedResponders.length > 0 ? (
                      <button
                        onClick={() => setExpandedAlertId(expandedAlertId === alert.id ? null : alert.id)}
                        className="px-4 py-2 rounded-xl bg-accent-yellow text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                      >
                        <UserCheck size={14} />
                        {t('flash.choose', { count: alert.acceptedResponders.length })}
                      </button>
                    ) : (
                      <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                        <Radio size={14} />
                        {t('flash.waiting')}
                      </span>
                    )
                  ) : isFull && !myAccepted && isGroupGame(alert.gameType) ? (
                    <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                      <Users size={14} />
                      {t('flash.full')}
                    </span>
                  ) : myAccepted ? (
                    alert.matchedResponderId === sessionUserId ? (
                      <button
                        onClick={() => onOpenChat(alert.id)}
                        className="px-4 py-2 rounded-xl bg-accent-green text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                      >
                        <MessageCircle size={14} />
                        {t('flash.discuss')}
                      </button>
                    ) : isGroupGame(alert.gameType) ? (
                      groupConvByAlert.has(alert.id) ? (
                        <button
                          onClick={() => onOpenChat(alert.id, groupConvByAlert.get(alert.id))}
                          className="px-4 py-2 rounded-xl bg-accent-green text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 card-shadow"
                        >
                          <MessageCircle size={14} />
                          {t('flash.discuss')}
                        </button>
                      ) : (
                        <span className="px-4 py-2 rounded-xl bg-accent-yellow/20 text-accent-yellow font-bold text-sm flex items-center gap-1.5">
                          <Loader2 size={14} className="animate-spin" />
                          {t('flash.waitingSelection')}
                        </span>
                      )
                    ) : (
                      <span className="px-4 py-2 rounded-xl bg-accent-yellow/20 text-accent-yellow font-bold text-sm flex items-center gap-1.5">
                        <Loader2 size={14} className="animate-spin" />
                        {t('flash.waitingSelection')}
                      </span>
                    )
                  ) : myDeclined ? (
                    <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                      <X size={14} />
                      {t('flash.refused')}
                    </span>
                  ) : responding === alert.id ? (
                    <span className="px-4 py-2 rounded-xl bg-white/10 text-[#f8fbff] font-bold text-sm flex items-center gap-1.5">
                      <Loader2 size={14} className="animate-spin" />
                      {t('flash.sending')}
                    </span>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleRespond(alert.id, 'declined')}
                        className="flex-1 py-2 rounded-xl bg-white/10 text-white font-bold text-sm active:scale-95 transition-transform flex items-center justify-center border border-white/15"
                      >
                        Passer
                      </button>
                      <button
                        onClick={() => handleRespond(alert.id, 'accepted')}
                        className="flex-1 py-2 rounded-xl bg-accent-yellow text-white font-bold text-sm active:scale-95 transition-transform flex items-center justify-center border border-white/15 card-shadow"
                      >
                        {t('flash.imIn')}
                      </button>
                    </div>
                  )}
                </div>

                {alert.gameType === 'tournoi' ? (
                  alert.isCreator && alert.acceptedCount > qualifiedCount && (
                    <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-white/10">
                      <Clock size={14} className="text-accent-yellow" />
                      <span className="text-xs text-accent-yellow/80">
                        {alert.acceptedCount - qualifiedCount} joueur{alert.acceptedCount - qualifiedCount > 1 ? 's' : ''} en liste d'attente
                      </span>
                    </div>
                  )
                ) : totalAccepted > 0 && (
                  <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-white/10">
                    <UserCheck size={14} className="text-accent-green" />
                    <span className="text-xs text-[#f8fbff]">
                      {totalAccepted > 1
                        ? t('flash.interestedPlayers', { count: totalAccepted })
                        : t('flash.interestedPlayersOne', { count: totalAccepted })}
                      {isGroupGame(alert.gameType) && alert.isCreator && alert.acceptedCount >= 1 ? ' — sélectionnez vos joueurs !' : ''}
                    </span>
                  </div>
                )}

                {alert.isCreator && alert.gameType === 'tournoi' && expandedAlertId === alert.id && alert.tournamentParticipants && (() => {
                  const creatorSlot = alert.creatorParticipates !== false ? 1 : 0;
                  const playerSlots = alert.playersNeeded - creatorSlot;
                  const acceptedSorted = alert.tournamentParticipants.filter((tp) =>
                    alert.acceptedResponders?.some((r) => r.responderId === tp.userId)
                  );
                  const qualifiedIds = new Set(acceptedSorted.slice(0, playerSlots).map((tp) => tp.userId));
                  return (
                  <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                    <p className="text-xs font-semibold text-accent-yellow uppercase tracking-wider mb-2">
                      Suivi des participants — {alert.playersNeeded} joueurs
                    </p>
                    {/* Creator (always participating if creatorParticipates) */}
                    {alert.creatorParticipates !== false && (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-accent-green/10 border border-accent-green/25">
                      <img src={alert.playerPhoto} alt={alert.playerName} loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[#f8fbff] text-sm truncate">{alert.playerName} (vous)</p>
                        <p className="text-[10px] text-accent-green font-semibold">Organisateur</p>
                      </div>
                      <Check size={16} className="text-accent-green shrink-0" />
                    </div>
                    )}
                    {alert.tournamentParticipants.map((tp) => {
                      const accepted = alert.acceptedResponders?.some((r) => r.responderId === tp.userId);
                      const declined = alert.tournamentDeclinedIds?.includes(tp.userId ?? '');
                      const qualified = accepted && tp.userId != null && qualifiedIds.has(tp.userId);
                      const onWaitingList = accepted && !qualified;
                      return (
                        <div
                          key={tp.email}
                          className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                            qualified ? 'bg-accent-green/10 border-accent-green/25' : onWaitingList ? 'bg-accent-yellow/5 border-accent-yellow/20' : declined ? 'bg-white/5 border-white/10' : 'bg-white/5 border-white/10'
                          }`}
                        >
                          {tp.photo ? (
                            <img src={tp.photo} alt={tp.name ?? ''} loading="lazy" className="w-9 h-9 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                              <Mail size={16} className="text-[#f8fbff]" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            {tp.found ? (
                              <p className="font-bold text-[#f8fbff] text-sm truncate">{tp.name}</p>
                            ) : (
                              <p className="font-bold text-[#f8fbff] text-sm truncate">{tp.email}</p>
                            )}
                            <p className="text-[10px] mt-0.5">
                              {!tp.found ? (
                                <span className="text-[#f8fbff]">Pas encore sur Pips</span>
                              ) : qualified ? (
                                <span className="text-accent-green font-semibold">Qualifié</span>
                              ) : onWaitingList ? (
                                <span className="text-accent-yellow font-semibold">Liste d'attente</span>
                              ) : declined ? (
                                <span className="text-[#f8fbff]">A refusé</span>
                              ) : (
                                <span className="text-[#f8fbff] font-semibold">En attente de réponse</span>
                              )}
                            </p>
                          </div>
                          {qualified && <Check size={16} className="text-accent-green shrink-0" />}
                          {onWaitingList && <Clock size={16} className="text-accent-yellow shrink-0" />}
                          {declined && <X size={16} className="text-[#f8fbff] shrink-0" />}
                          {!accepted && !declined && tp.found && (
                            <Loader2 size={14} className="text-accent-yellow/60 animate-spin shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  );
                })()}

                {alert.isCreator && expandedAlertId === alert.id && alert.acceptedResponders && alert.gameType !== 'tournoi' && (
                  <div className="mt-3 pt-3 border-t border-surface-200 space-y-2">
                    <p className="text-xs font-semibold text-accent-yellow uppercase tracking-wider mb-2">
                      {alert.gameType === 'chouette' ? t('flash.pickChouettePlayers') : alert.gameType === 'tournoi' ? t('flash.pickTournamentPlayers') : t('flash.pickOpponent')}
                    </p>
                    {alert.acceptedResponders.map((responder) => {
                      const isSelected = selectedChouettePlayers.has(responder.responderId);
                      return (
                      <div
                        key={responder.responderId}
                        className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/10 cursor-pointer active:scale-[0.98] transition-transform"
                        onClick={() => setPreviewResponder({ alertId: alert.id, gameType: alert.gameType, responder })}
                      >
                        {isGroupGame(alert.gameType) && (
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleChouettePlayer(responder.responderId); }}
                            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all shrink-0 ${
                              isSelected ? 'bg-accent-green border-2 border-accent-green' : 'border-2 border-white/30'
                            }`}
                          >
                            {isSelected && <Check size={14} className="text-white" />}
                          </button>
                        )}
                        <img src={responder.photo} alt={responder.name} loading="lazy" className="w-10 h-10 rounded-full object-cover" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-[#f8fbff] text-sm truncate">{responder.name}</p>
                          </div>
                          {responder.skill && (
                            <p className="text-xs text-[#f8fbff] mt-0.5">Niveau : {responder.skill}</p>
                          )}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewResponder({ alertId: alert.id, gameType: alert.gameType, responder });
                          }}
                          className="px-3 py-2 rounded-lg bg-accent-green text-white font-bold text-xs active:scale-95 transition-transform flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <MessageCircle size={14} />
                          Voir
                        </button>
                      </div>
                      );
                    })}
                    {isGroupGame(alert.gameType) && (
                      <button
                        onClick={() => handleFormChouetteGroup(alert.id)}
                        disabled={selectedChouettePlayers.size === 0 || formingGroup}
                        className="w-full mt-2 py-3 rounded-xl bg-accent-green text-white font-bold text-sm active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-30 card-shadow"
                      >
                        {formingGroup ? <Loader2 size={16} className="animate-spin" /> : alert.gameType === 'tournoi' ? <Trophy size={16} /> : <Users size={16} />}
                        {formingGroup ? t('flash.formingGroup') : t('flash.formGroupCount', { count: selectedChouettePlayers.size, s: selectedChouettePlayers.size > 1 ? 's' : '' })}
                      </button>
                    )}
                  </div>
                )}

                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Broadcast modal */}
      {showBroadcast && (
        <FlashBroadcastModal
          sessionUserId={sessionUserId}
          onClose={() => setShowBroadcast(false)}
          onBroadcastComplete={handleBroadcastComplete}
        />
      )}

      {/* Responder photo preview modal — same style as MatchRequests detail */}
      {previewResponder && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewResponder(null)}
        >
          <div
            className="relative h-[600px] max-w-sm mx-auto w-full rounded-3xl overflow-hidden card-shadow-lg animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewResponder.responder.photo}
              alt={previewResponder.responder.name}
              className="w-full h-full object-cover"
            />
            

            <button
              onClick={() => setPreviewResponder(null)}
              className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/40 backdrop-blur flex items-center justify-center active:scale-90 transition-transform"
            >
              <X size={20} className="text-white" />
            </button>

            {previewResponder.responder.isVip && (
              <div className="absolute top-3 right-3 z-10">
                <span className="px-2 py-0.5 rounded-full bg-accent-yellow/90 backdrop-blur-sm text-white text-[10px] font-bold">VIP</span>
              </div>
            )}

            {isGroupGame(previewResponder.gameType) && selectedChouettePlayers.has(previewResponder.responder.responderId) && (
              <div className="absolute top-14 right-3 z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-green/90 backdrop-blur-sm">
                <Check size={14} className="text-white" />
                <span className="text-xs font-bold text-white">Sélectionné</span>
              </div>
            )}

            <div className="absolute bottom-0 left-0 right-0 p-5">
              <h2 className="font-display text-3xl font-bold text-white leading-tight mb-2">
                {previewResponder.responder.name}
              </h2>

              <div className="flex flex-wrap gap-2 mb-4">
                <SkillBadge skill={previewResponder.responder.skill as SkillLevel | null} />
                <EquipmentBadge equipment={previewResponder.responder.equipment} />
                <StyleBadge style={previewResponder.responder.style} />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => handlePassResponder(previewResponder.alertId, previewResponder.responder.responderId)}
                  disabled={selectingResponder === previewResponder.responder.responderId}
                  className="flex-1 py-3.5 rounded-2xl bg-white/90 backdrop-blur-sm text-accent-coral font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
                >
                  {selectingResponder === previewResponder.responder.responderId ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <X size={18} />
                  )}
                  Passer
                </button>
                {isGroupGame(previewResponder.gameType) ? (
                  <button
                    onClick={() => {
                      toggleChouettePlayer(previewResponder.responder.responderId);
                      setPreviewResponder(null);
                    }}
                    disabled={selectingResponder === previewResponder.responder.responderId}
                    className="flex-1 py-3.5 rounded-2xl bg-accent-green text-white font-bold active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50 card-shadow"
                  >
                    {selectedChouettePlayers.has(previewResponder.responder.responderId) ? <UserMinus size={18} /> : <UserPlus size={18} />}
                    {selectedChouettePlayers.has(previewResponder.responder.responderId) ? 'Retirer' : 'Ajouter'}
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      const aid = previewResponder.alertId;
                      const rid = previewResponder.responder.responderId;
                      setSelectingResponder(rid);
                      setPreviewResponder(null);
                      onSelectResponder(aid, rid);
                    }}
                    disabled={selectingResponder === previewResponder.responder.responderId}
                    className="flex-1 py-3.5 rounded-2xl bg-accent-green text-white font-bold active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50 card-shadow"
                  >
                    {selectingResponder === previewResponder.responder.responderId ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <MessageCircle size={18} />
                    )}
                    {selectingResponder === previewResponder.responder.responderId ? t('flash.sending') : 'Matcher'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sender photo preview modal */}
      {previewSender && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={() => setPreviewSender(null)}
        >
          <div
            className="relative h-[600px] max-w-sm mx-auto w-full rounded-3xl border border-white/15 overflow-hidden card-shadow animate-slide-up flex flex-col justify-end"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewSender.playerPhoto}
              alt={previewSender.playerName}
              className="absolute inset-0 w-full h-full object-cover"
            />

            <button
              onClick={() => setPreviewSender(null)}
              className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/40 backdrop-blur flex items-center justify-center active:scale-90 transition-transform"
            >
              <X size={20} className="text-white" />
            </button>

            <div className="px-5 pb-5 pt-4 relative z-10">
              <div className="flex items-center gap-2 mb-1">
                <p className="font-display text-xl font-bold text-[#f8fbff]">{previewSender.playerName}</p>
                {previewSender.isVip && (
                  <span className="px-2 py-0.5 rounded-full bg-accent-yellow/15 text-accent-yellow text-[10px] font-bold border border-accent-yellow/30">VIP</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                <SkillBadge skill={previewSender.skill} />
                <EquipmentBadge equipment={previewSender.equipment} />
                <StyleBadge style={previewSender.style} />
              </div>
              {!previewSender.isCreator && previewSender.myResponseStatus !== 'accepted' && previewSender.myResponseStatus !== 'declined' && (
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      handleRespond(previewSender.id, 'declined');
                      setPreviewSender(null);
                    }}
                    disabled={responding === previewSender.id}
                    className="flex-1 h-14 rounded-2xl bg-white/10 text-[#f8fbff] active:scale-90 transition-transform flex items-center justify-center border border-white/15 disabled:opacity-50"
                  >
                    {responding === previewSender.id ? <Loader2 size={24} className="animate-spin" /> : <X size={28} />}
                  </button>
                  <button
                    onClick={() => {
                      handleRespond(previewSender.id, 'accepted');
                      setPreviewSender(null);
                    }}
                    disabled={responding === previewSender.id}
                    className="flex-1 h-14 rounded-2xl bg-accent-yellow text-white font-bold active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50 card-shadow"
                  >
                    {responding === previewSender.id ? <Loader2 size={24} className="animate-spin" /> : <Check size={28} />}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
