import { Browser } from '@capacitor/browser';
// SÉCURITÉ GLOBALE : Force la présence de Browser dans le contexte global de la WebView iOS
if (typeof window !== 'undefined' && !(window as any).Browser) {
  (window as any).Browser = Browser;
}
import { App as CapApp } from '@capacitor/app';
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { TabId, UserProfile, Player, Conversation, ConversationParticipant, Message } from '@/types';
import { Login } from '@/components/Login';
import { Onboarding } from '@/components/Onboarding';
import { Discover } from '@/components/Discover';
import { Chats } from '@/components/Chats';
import { ProfilePage } from '@/components/ProfilePage';
import { BottomNav } from '@/components/BottomNav';
import { FlashTable, applySameDayAlertExclusivity } from '@/components/FlashTable';
import { FlashBroadcastModal } from '@/components/FlashBroadcastModal';
import { Leaderboard } from '@/components/Leaderboard';
import { Contacts } from '@/components/Contacts';
import { MatchRequests } from '@/components/MatchRequests';
import { PrivacyPolicy } from '@/components/PrivacyPolicy';
import { TermsOfService } from '@/components/TermsOfService';
import { AdminDashboard } from '@/components/AdminDashboard';
import { Settings } from '@/components/Settings';
import { FilterModal } from '@/components/FilterModal';
import { ReportBlockModal } from '@/components/ReportBlockModal';
import type { ProfileFilters } from '@/components/FilterModal';
import { Dices, Check, Radio, Shield, User, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { compressPhoto } from '@/lib/compressPhoto';
import { registerPushNotifications, unregisterPushNotifications, resetBadgeCount, type PushNotificationTapPayload } from '@/lib/pushNotifications';
import { useTranslation } from 'react-i18next';
import { applyUserLanguage } from '@/lib/i18n';

type ProfileRow = {
  id: string;
  name: string;
  age: string;
  neighborhood: string;
  photo: string;
  skill: string;
  equipment: string;
  style: string;
  is_vip: boolean;
  bio: string;
  latitude: number | null;
  longitude: number | null;
  location_manual: boolean | null;
  default_match_radius_km: number;
  gender: string | null;
};

type MatchRow = {
  id: string;
  user1_id: string;
  user2_id: string;
  created_at: string;
  status: string;
  flash_alert_id: string | null;
  is_group_match: boolean;
  flash_message?: string | null;
  flash_venue?: string | null;
  flash_time?: string | null;
};

type MessageRow = {
  id: string;
  match_id: string;
  group_conversation_id: string | null;
  sender_id: string;
  text: string;
  created_at: string;
};

type ConversationWithMatch = Conversation & { matchId: string; otherUserId: string };

type PendingRequest = {
  matchId: string;
  player: Player;
  createdAt: string;
  flashAlertId?: string;
  flashMessage?: string;
  flashVenue?: string;
  flashTime?: string;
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

function profileRowToPlayer(p: ProfileRow, origin?: { latitude?: number | null; longitude?: number | null } | null): Player {
  let distanceKm = 0;
  if (
    origin &&
    origin.latitude != null &&
    origin.longitude != null &&
    p.latitude != null &&
    p.longitude != null
  ) {
    distanceKm = Math.max(0, Math.round(haversineKm(origin.latitude, origin.longitude, p.latitude, p.longitude)));
  }
  return {
    id: p.id,
    name: p.name,
    age: parseInt(p.age, 10) || 0,
    photo: p.photo || '',
    neighborhood: p.neighborhood || '',
    distanceKm,
    skill: p.skill as Player['skill'],
    equipment: p.equipment as Player['equipment'],
    style: p.style as Player['style'],
    isVip: p.is_vip,
    bio: p.bio || '',
    gender: (p.gender as Player['gender']) ?? null,
  };
}

function profileRowToUserProfile(p: ProfileRow): UserProfile {
  return {
    name: p.name,
    age: p.age,
    neighborhood: p.neighborhood,
    skill: p.skill as UserProfile['skill'],
    equipment: p.equipment as UserProfile['equipment'],
    style: p.style as UserProfile['style'],
    photo: p.photo,
    isVip: p.is_vip,
    latitude: p.latitude,
    longitude: p.longitude,
    locationManual: p.location_manual ?? false,
    defaultMatchRadiusKm: p.default_match_radius_km ?? 10,
    gender: (p.gender as UserProfile['gender']) ?? null,
  };
}


let localSeenConvs = new Set<string>();
let localSeenMsgCounts = new Map<string, number>();

function writeSafeRef<T>(ref: unknown, value: T, target: "convs" | "msgCounts") {
  if (target === "convs" && value instanceof Set) localSeenConvs = value;
  if (target === "msgCounts" && value instanceof Map) localSeenMsgCounts = value;
  if (ref && (typeof ref === "object" || typeof ref === "function") && !Object.isFrozen(ref)) {
    try { (ref as { current: T }).current = value; } catch {}
  }
}

function readSafeConvs(ref: unknown): Set<string> {
  if (ref && typeof ref === "object" && "current" in ref && (ref as { current?: unknown }).current instanceof Set) {
    return (ref as { current: Set<string> }).current;
  }
  return localSeenConvs;
}

function readSafeMsgCounts(ref: unknown): Map<string, number> {
  if (ref && typeof ref === "object" && "current" in ref && (ref as { current?: unknown }).current instanceof Map) {
    return (ref as { current: Map<string, number> }).current;
  }
  return localSeenMsgCounts;
}

function App() {
    // --- ÉCOUTEUR DE CONNEXION APPLE ---
      useEffect(() => {
        const handleAppUrlOpen = async (event: { url: string }) => {
          const url = event.url;
          if (!url.includes('com.pips.backgammon')) return;

          try {
            const urlObj = new URL(url);
            const hashStr = url.includes('#') ? url.split('#')[1] : '';
            const hashParamsCheck = new URLSearchParams(hashStr);
            const oauthErr =
              urlObj.searchParams.get('error_description') ||
              urlObj.searchParams.get('error') ||
              hashParamsCheck.get('error_description') ||
              hashParamsCheck.get('error');
            if (oauthErr) {
              alert('Erreur Apple OAuth : ' + oauthErr);
              return;
            }
            const code = urlObj.searchParams.get('code');

            if (code) {
              // Fermeture 100% sécurisée via l'API native Capacitor (zéro variable globale)
              try {
                await (window as any).Capacitor?.Plugins?.Browser?.close();
              } catch (e) {}

              const { data, error } = await supabase.auth.exchangeCodeForSession(code);
              if (error) {
                console.error('Erreur PKCE :', error.message);
                setAuthError('Erreur de connexion : ' + error.message);
              } else if (data?.session) {
                setSession(data.session);
              }
              return;
            }

            if (url.includes('#access_token=')) {
              try {
                await (window as any).Capacitor?.Plugins?.Browser?.close();
              } catch (e) {}

              const hashParams = new URLSearchParams(url.split('#')[1]);
              const access_token = hashParams.get('access_token');
              const refresh_token = hashParams.get('refresh_token');

              if (access_token && refresh_token) {
                const { data } = await supabase.auth.setSession({ access_token, refresh_token });
                if (data?.session) setSession(data.session);
              }
            }
          } catch (err) {
            console.error('Erreur URL :', err);
          }
        };

        const appPlugin = (window as any).Capacitor?.Plugins?.App;
        if (appPlugin) {
          appPlugin.addListener('appUrlOpen', handleAppUrlOpen);
        }
        const onWindowAppUrlOpen = (e: any) => {
          if (e?.url) handleAppUrlOpen({ url: e.url });
        };
        window.addEventListener('appUrlOpen', onWindowAppUrlOpen);
        return () => window.removeEventListener('appUrlOpen', onWindowAppUrlOpen);
      }, []);
    
    const { t } = useTranslation();
    const [session, setSession] = useState<Session | null>(null);
    const [authReady, setAuthReady] = useState(false);
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [profileLoaded, setProfileLoaded] = useState(false);
    const [activeTab, setActiveTab] = useState<TabId>('discover');
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [players, setPlayers] = useState<Player[]>([]);
    const [playersLoading, setPlayersLoading] = useState(true);
    const [conversations, setConversations] = useState<ConversationWithMatch[]>([]);
    const conversationsRef = useRef<ConversationWithMatch[]>([]);
    conversationsRef.current = conversations;
    const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
    const pendingRequestsRef = useRef<PendingRequest[]>([]);
    pendingRequestsRef.current = pendingRequests;
    const [authError, setAuthError] = useState<string | null>(null);
    const profileRef = useRef<UserProfile | null>(null);
    profileRef.current = profile;
    const loadedPlayersForUserRef = useRef<string | null>(null);

    useEffect(() => {
        const handleOnline = () => {
            setAuthError(null);
        };
        window.addEventListener("online", handleOnline);
        return () => window.removeEventListener("online", handleOnline);
    }, []);
    const [initialConversationId, setInitialConversationId] = useState<string | null>(null);
    const [pendingOpenChatFlashAlertId, setPendingOpenChatFlashAlertId] = useState<string | null>(null);
    const [flashSuccess, setFlashSuccess] = useState(false);
    const [connectSuccess, setConnectSuccess] = useState(false);
    const [discoverIndex, setDiscoverIndex] = useState(0);
    const discoverIndexKey = session?.user ? `pips_discover_index_${session.user.id}` : null;
    
    // Restore discover index from localStorage when session changes.
    // Only restore on sign-in — never touch the index on sign-out,
    // otherwise we'd reset to 0 and overwrite the saved position.
    useEffect(() => {
        if (!session?.user) return;
        const discoverKey = `pips_discover_index_${session.user.id}`;
        try {
            const discoverStored = localStorage.getItem(discoverKey);
            setDiscoverIndex(discoverStored ? Math.max(0, parseInt(discoverStored, 10) || 0) : 0);
        } catch {
            setDiscoverIndex(0);
        }
    }, [session, profile]);
    
    const [showFlashBroadcast, setShowFlashBroadcast] = useState(false);
    const [showContacts, setShowContacts] = useState(false);
    const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
    const [showTerms, setShowTerms] = useState(false);
    const [showAdmin, setShowAdmin] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showFilters, setShowFilters] = useState(false);
    useEffect(() => { console.log("[Push] App mounted"); }, []);
    const [reportBlockPlayer, setReportBlockPlayer] = useState<Player | null>(null);
    const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
    const [profileFilters, setProfileFilters] = useState<ProfileFilters>({ gender: 'all', skills: [], styles: [], ageMin: 18, ageMax: 99, maxDistanceKm: 100 });
    const isAdmin = session?.user?.email === 'emericthebaut@gmail.com';
    const [flashAlertCount, setFlashAlertCount] = useState(0);
    const [flashRefreshSignal, setFlashRefreshSignal] = useState(0);
    const [flashResponseCount, setFlashResponseCount] = useState(0);
    const rawFlashResponseCountRef = useRef(0);
    const seenFlashResponseBaselineRef = useRef(0);
    const [tournamentReadyCount, setTournamentReadyCount] = useState(0);
    const seenTournamentsRef = useRef<Set<string>>(new Set());
    const seenConversationsRef = useRef<Set<string>>(new Set());
    const seenMessageCountsRef = useRef>(new Map());
    const lastMsgTimestampRef = useRef>(new Map());
    const loadingConversationsRef = useRef(false);
    const [unseenChatCount, setUnseenChatCount] = useState(0);
    
    
    // Auth state listener + initial session
    useEffect(() => {
        if (!supabase) {
            setAuthReady(true);
            return;
        }
        
        // Detect OAuth errors in URL hash (e.g. #error=..., #error_description=...)
        const checkUrlForErrors = () => {
            const hash = window.location.hash.substring(1);
            const params = new URLSearchParams(hash);
            const error = params.get('error');
            const errorDescription = params.get('error_description');
            if (error) {
                setAuthError(errorDescription || error);
                // Clean the URL
                window.history.replaceState(null, '', window.location.pathname);
            }
        };
        checkUrlForErrors();
        
        supabase.auth.onAuthStateChange((_event, sess) => {
            (async () => {
                setSession(sess);
                if (!sess) {
                    setProfile(null);
                    setProfileLoaded(false);
                    setConversations([]);
                    setPlayers([]);
                } else {
                    applyUserLanguage(sess.user.id);
                    resetBadgeCount(sess.user.id);
                    window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resetBadgeCount(sess.user.id); });
                    CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) resetBadgeCount(sess.user.id); });
                                        console.log('[Push] onAuthStateChange user:', sess.user.id, sess.user.email);
                    registerPushNotifications(sess.user.id, (payload: PushNotificationTapPayload) => {
                        const { type, flashAlertId } = payload;
                        const isFlashNotification =
                            Boolean(flashAlertId) ||
                            type === 'flash_alert' ||
                            type === 'flash_response' ||
                            type === 'flash' ||
                            type.includes('flash') ||
                            type.includes('alert');
                        if (isFlashNotification) {
                            setFlashRefreshSignal((prev) => prev + 1);
                            window.dispatchEvent(new CustomEvent('pips:refresh-flash-alerts', { detail: { flashAlertId } }));
                            setActiveTab('flash');
                        } else if (type === 'match_request') {
                            setActiveTab('players');
                        } else {
                            setActiveTab('chats');
                        }
                    }, { forceEnable: true });
                }
            })();
        });
        
        // Explicitly check session on load (covers OAuth redirect return)
        supabase.auth.getSession().then(({ data }) => {
            setSession(data.session);
            setAuthReady(true);
            // If we got a session from the URL, clean the hash
            if (data.session && window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname);
            }
        }).catch(() => {
            setAuthReady(true);
        });
        
        // Re-check session when page becomes visible (covers iOS Safari returning from OAuth)
        const onVisibilityChange = async () => {
            if (document.visibilityState === 'visible') {
                const { data } = await supabase.auth.getSession();
                if (data.session) setSession(data.session);
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        
        // Re-check on pageshow (covers back/forward navigation after OAuth redirect)
        const onPageShow = async () => {
            const { data } = await supabase.auth.getSession();
            if (data.session) setSession(data.session);
        };
        window.addEventListener('pageshow', onPageShow);
        
        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('pageshow', onPageShow);
        };
    }, []);
    
    // Load profile when session changes
    useEffect(() => {
        if (!supabase || !session?.user) return;
        let cancelled = false;
        (async () => {
            const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .maybeSingle();
            if (cancelled) return;
            if (error) {
                setAuthError(t('errors.authFailed'));
                setProfileLoaded(true);
                return;
            }
            if (data) {
                const userProfile = profileRowToUserProfile(data as ProfileRow);
                setProfile(userProfile);
                setProfileLoaded(true);
                setShowOnboarding(false);
                // Auto-recompress oversized photo to reduce payload for everyone
                if (userProfile.photo && userProfile.photo.length > 30_000) {
                    const compressed = await compressPhoto(userProfile.photo);
                    if (compressed.length < userProfile.photo.length) {
                        await supabase.from('profiles').update({ photo: compressed }).eq('id', session.user.id);
                        setProfile({ ...userProfile, photo: compressed });
                    }
                }
            } else {
                setProfile(null);
                setProfileLoaded(true);
                setShowOnboarding(true);
            }
        })();
        return () => { cancelled = true; };
    }, [session]);
    
    // Load players (other users' profiles)
    const loadPlayers = useCallback(async () => {
        if (!supabase || !session?.user) {
            setPlayersLoading(false);
            return;
        }
        loadedPlayersForUserRef.current = session.user.id;
        setPlayersLoading(true);
        try {
            const { data } = await supabase
            .from('profiles')
            .select('*')
            .neq('id', session.user.id);
            if (data) {
                const allPlayers = data.map((p) => profileRowToPlayer(p as ProfileRow, profileRef.current ?? undefined));
                setPlayers(allPlayers);
            }
        } finally {
            setPlayersLoading(false);
        }
    }, [session]);
    
    useEffect(() => {
        if (!session?.user) {
            loadedPlayersForUserRef.current = null;
            return;
        }
        if (profile) {
            if (loadedPlayersForUserRef.current !== session.user.id) {
                loadPlayers();
            }
        } else if (profileLoaded) {
            setPlayersLoading(false);
        }
    }, [session, profile, profileLoaded, loadPlayers]);
    
    // Load blocked user IDs
    useEffect(() => {
        if (!supabase || !session?.user) return;
        (async () => {
            const { data } = await supabase
            .from('user_blocks')
            .select('blocked_id')
            .eq('blocker_id', session.user.id);
            if (data) {
                setBlockedUserIds(new Set((data as { blocked_id: string }[]).map((r) => r.blocked_id)));
            }
        })();
    }, [session]);
    
    const activeFilterCount = (profileFilters.gender !== 'all' ? 1 : 0) + (profileFilters.skills.length > 0 ? 1 : 0) + (profileFilters.styles.length > 0 ? 1 : 0) + (profileFilters.ageMin !== 18 || profileFilters.ageMax !== 99 ? 1 : 0) + (profileFilters.maxDistanceKm !== 100 ? 1 : 0);
    
    const filteredPlayers = useMemo(() => {
        return players.filter((p) => {
            if (blockedUserIds.has(p.id)) return false;
            if (profileFilters.gender !== 'all' && p.gender !== profileFilters.gender) return false;
            if (profileFilters.skills.length > 0 && (!p.skill || !profileFilters.skills.includes(p.skill))) return false;
            if (profileFilters.styles.length > 0 && !profileFilters.styles.includes(p.style)) return false;
            if (p.age < profileFilters.ageMin || p.age > profileFilters.ageMax) return false;
            if (profileFilters.maxDistanceKm < 100 && p.distanceKm > profileFilters.maxDistanceKm) return false;
            return true;
        });
    }, [players, profileFilters, blockedUserIds]);
    
    // Clamp discover index when filtered list shrinks (but not when the list
    // is temporarily empty during sign-out / loading — that would reset to 0)
    useEffect(() => {
        if (filteredPlayers.length > 0 && discoverIndex >= filteredPlayers.length) {
            setDiscoverIndex(Math.max(0, filteredPlayers.length - 1));
        }
    }, [filteredPlayers, discoverIndex]);
    
    // Persist discover index to localStorage whenever it changes.
    // Skip when there's no session (sign-out) or no players loaded yet,
    // so we don't overwrite the saved position with 0.
    useEffect(() => {
        if (!discoverIndexKey || filteredPlayers.length === 0) return;
        try {
            localStorage.setItem(discoverIndexKey, String(discoverIndex));
        } catch { /* ignore */ }
    }, [discoverIndex, discoverIndexKey, filteredPlayers.length]);
    
    // Refresh GPS position on app launch so distances stay accurate,
    // but skip if the user manually set their location on the map
    useEffect(() => {
        if (!supabase || !session?.user || !profile) return;
        if (profile.locationManual) return;
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
                                                 async (pos) => {
                                                     const lat = pos.coords.latitude;
                                                     const lng = pos.coords.longitude;
                                                     // Only update if position has meaningfully changed (>10m)
                                                     if (
                                                         profile.latitude != null &&
                                                         profile.longitude != null &&
                                                         haversineKm(profile.latitude, profile.longitude, lat, lng) < 0.01
                                                         ) return;
                                                     await supabase!
                                                     .from('profiles')
                                                     .update({ latitude: lat, longitude: lng })
                                                     .eq('id', session.user.id);
                                                     setProfile({ ...profile, latitude: lat, longitude: lng });
                                                 },
                                                 () => { /* user denied or unavailable — keep saved position */ },
                                                 { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
                                                 );
    }, [session, profile]);
    
    // Load seen tournament IDs from localStorage when session changes
    useEffect(() => {
        if (!session?.user) return;
        const key = `pips_seen_tournaments_${session.user.id}`;
        try {
            const stored = localStorage.getItem(key);
            seenTournamentsRef.current = new Set(stored ? JSON.parse(stored) : []);
        } catch {
            seenTournamentsRef.current = new Set();
        }
        try {
            const seenResp = localStorage.getItem(`pips_seen_flash_responses_${session.user.id}`);
            seenFlashResponseBaselineRef.current = seenResp ? Math.max(0, parseInt(seenResp, 10) || 0) : 0;
        } catch {
            seenFlashResponseBaselineRef.current = 0;
        }
    }, [session]);
    
    // Load seen conversation IDs from localStorage when session changes
    useEffect(() => {
        if (!session?.user) return;
        const key = `pips_seen_chats_${session.user.id}`;
        const msgKey = `pips_seen_msg_counts_${session.user.id}`;
        try {
            const stored = localStorage.getItem(key);
            writeSafeRef(seenConversationsRef, new Set(stored ? JSON.parse(stored) : []), "convs");
            const storedMsg = localStorage.getItem(msgKey);
            writeSafeRef(seenMessageCountsRef, new Map(storedMsg ? JSON.parse(storedMsg) : []), "msgCounts");
        } catch {
            writeSafeRef(seenConversationsRef, new Set(), "convs");
            writeSafeRef(seenMessageCountsRef, new Map(), "msgCounts");
        }
    }, [session]);
    
    // Compute unseen chat count:
    //  - accepted 1v1 flash matches where I'm the responder, not yet seen
    //  - 1v1 conversations with new incoming messages I haven't seen
    //  - group (chouette) conversations with new incoming messages I haven't seen
    useEffect(() => {
        if (!session?.user) return;
        const userId = session.user.id;
        let unseen = 0;
        conversations.forEach((c) => {
            if (c.isBroadcast) {
                const incomingCount = c.messages.filter(
                                                        (m) => m.senderId !== 'me' && m.senderId !== 'system'
                                                        ).length;
                const seenCount = readSafeMsgCounts(seenMessageCountsRef).get(c.id) ?? 0;
                if (incomingCount > seenCount) unseen += 1;
            } else if (c.isGroup) {
                // Count incoming (non-self, non-system) messages beyond what we've seen
                const incomingCount = c.messages.filter(
                                                        (m) => m.senderId !== 'me' && m.senderId !== 'system'
                                                        ).length;
                const seenCount = readSafeMsgCounts(seenMessageCountsRef).get(c.id) ?? 0;
                if (incomingCount > seenCount) unseen += 1;
            } else {
                // Count incoming (non-self) messages beyond what we've seen
                const incomingCount = c.messages.filter((m) => m.senderId !== 'me').length;
                const seenCount = readSafeMsgCounts(seenMessageCountsRef).get(c.id) ?? 0;
                if (incomingCount > seenCount) {
                    unseen += 1;
                } else {
                    // Classic (non-flash) match I initiated: notify when the responder accepts it
                    if (!c.flashAlertId && c.matchStatus === 'accepted' && c.isInitiator && c.messages.length === 0) {
                        if (!readSafeConvs(seenConversationsRef).has(c.id)) unseen += 1;
                    }
                    // Flash match I responded to: notify when the creator selects me
                    if (c.matchStatus === 'accepted' && !c.isInitiator && c.messages.length === 0) {
                        if (!readSafeConvs(seenConversationsRef).has(c.id)) unseen += 1;
                    }
                }
            }
        });
        setUnseenChatCount(unseen);
    }, [conversations, session]);
    
    // Mark all conversations as seen when visiting chats tab
    useEffect(() => {
        if (activeTab !== 'chats' || !session?.user) return;
        const seen = new Set(readSafeConvs(seenConversationsRef));
        const msgCounts = new Map(readSafeMsgCounts(seenMessageCountsRef));
        conversations.forEach((c) => {
            seen.add(c.id);
            if (c.isBroadcast || c.isGroup) {
                const incomingCount = c.messages.filter(
                                                        (m) => m.senderId !== 'me' && m.senderId !== 'system'
                                                        ).length;
                msgCounts.set(c.id, incomingCount);
            } else {
                const incomingCount = c.messages.filter((m) => m.senderId !== 'me').length;
                msgCounts.set(c.id, incomingCount);
            }
        });
        writeSafeRef(seenConversationsRef, seen, "convs");
        writeSafeRef(seenMessageCountsRef, msgCounts, "msgCounts");
        setUnseenChatCount(0);
        const key = `pips_seen_chats_${session.user.id}`;
        const msgKey = `pips_seen_msg_counts_${session.user.id}`;
        try {
            localStorage.setItem(key, JSON.stringify(Array.from(seen)));
            localStorage.setItem(msgKey, JSON.stringify(Array.from(msgCounts.entries())));
        } catch { /* ignore */ }
    }, [activeTab, conversations, session]);
    
    // Load matches + messages for this user
    const loadConversations = useCallback(async () => {
        if (!supabase || !session?.user) return;
        if (loadingConversationsRef.current) return;
        loadingConversationsRef.current = true;
        try {
            const userId = session.user.id;
            
            const { data: matches } = await supabase
            .from('matches')
            .select('*')
            .or(`user1_id.eq.${userId},user2_id.eq.${userId}`);
            
            // Load group conversations where user is creator or accepted responder
            const { data: groupConvRows } = await supabase
            .from('group_conversations')
            .select('id, flash_alert_id, created_by, title');
            
            let groupConvIds: string[] = [];
            let groupFlashAlertIds: string[] = [];
            let groupCreatorIds: string[] = [];
            (groupConvRows as { id: string; flash_alert_id: string | null; created_by: string }[] | null)?.forEach((g) => {
                if (g.created_by === userId) {
                    groupConvIds.push(g.id);
                    if (g.flash_alert_id) groupFlashAlertIds.push(g.flash_alert_id);
                    groupCreatorIds.push(g.created_by);
                }
            });
            
            // Also find group conversations where the user is a participant (non-creator members).
            // We query group_conversation_participants for the user's own rows (RLS allows this).
            // The old approach used flash_responses + flash_alert_id, but flash_alert_id is NULL
            // after the alert is deleted post group-formation.
            if (groupConvRows && groupConvRows.length > 0) {
                const allGroupConvIds = (groupConvRows as { id: string }[]).map((g) => g.id);
                const { data: myParticipations } = await supabase
                .from('group_conversation_participants')
                .select('group_conversation_id')
                .eq('user_id', userId)
                .is('left_at', null)
                .in('group_conversation_id', allGroupConvIds);
                const myGroupConvIds = new Set((myParticipations as { group_conversation_id: string }[] | null)?.map((r) => r.group_conversation_id));
                (groupConvRows as { id: string; flash_alert_id: string | null; created_by: string }[] | null)?.forEach((g) => {
                    if (myGroupConvIds.has(g.id) && !groupConvIds.includes(g.id)) {
                        groupConvIds.push(g.id);
                        if (g.flash_alert_id) groupFlashAlertIds.push(g.flash_alert_id);
                        groupCreatorIds.push(g.created_by);
                    }
                });
            }
            
            // Filter out group conversations the user has left
            let leftGroupConvIds = new Set<string>();
            if (groupConvIds.length > 0) {
                const { data: leftParticipations } = await supabase
                .from('group_conversation_participants')
                .select('group_conversation_id')
                .eq('user_id', userId)
                .not('left_at', 'is', null)
                .in('group_conversation_id', groupConvIds);
                (leftParticipations as { group_conversation_id: string }[] | null)?.forEach((r) => {
                    leftGroupConvIds.add(r.group_conversation_id);
                });
                groupConvIds = groupConvIds.filter((id) => !leftGroupConvIds.has(id));
                groupFlashAlertIds = (groupConvRows as { id: string; flash_alert_id: string | null; created_by: string }[] | null)
                ?.filter((g) => groupConvIds.includes(g.id) && g.flash_alert_id)
                .map((g) => g.flash_alert_id as string) ?? [];
            }
            
            if ((!matches || matches.length === 0) && groupConvIds.length === 0) {
                // Still load broadcasts even if no matches/groups
                const { data: broadcasts } = await supabase
                .from('admin_broadcasts')
                .select('id, sender_id, text, created_at')
                .order('created_at', { ascending: true });
                let broadcastRows = (broadcasts as { id: string; sender_id: string; text: string; created_at: string }[] | null) ?? [];
                const { data: dismissedIds } = await supabase
                .from('dismissed_broadcasts')
                .select('broadcast_id')
                .eq('user_id', session.user.id);
                const dismissedSet = new Set((dismissedIds as { broadcast_id: string }[] | null)?.map((d) => d.broadcast_id));
                broadcastRows = broadcastRows.filter((b) => !dismissedSet.has(b.id));
                if (broadcastRows.length > 0 || isAdmin) {
                    const adminId = broadcastRows.length > 0 ? broadcastRows[0].sender_id : session.user.id;
                    const adminProfile = await supabase
                    .from('profiles')
                    .select('name, photo')
                    .eq('id', adminId)
                    .maybeSingle();
                    const adminPhoto = (adminProfile.data as { name: string; photo: string } | null)?.photo ?? '';
                    setConversations([{
                        id: 'admin-broadcasts',
                        matchId: '',
                        otherUserId: '',
                        playerId: '',
                        playerName: t('chats.announcements'),
                        playerPhoto: adminPhoto,
                        playerIsVip: false,
                        isBroadcast: true,
                        matchStatus: 'accepted',
                        isInitiator: isAdmin,
                        lastActivity: broadcastRows.length > 0
                        ? new Date(broadcastRows[broadcastRows.length - 1].created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                        : t('common.new'),
                        messages: broadcastRows.map((b) => ({
                            id: b.id,
                            senderId: b.sender_id === session.user.id ? 'me' : 'admin',
                            text: b.text,
                            timestamp: new Date(b.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                        })),
                    }]);
                    if (broadcastRows.length > 0) {
                        (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', broadcastRows[broadcastRows.length - 1].created_at) : undefined);
                    }
                } else {
                    setConversations([]);
                }
                setPendingRequests([]);
                return;
            }
            
            const allMatches = ((matches ?? []) as MatchRow[]).filter((m) => !m.is_group_match);
            const matchIds = allMatches.map((m) => m.id);
            const { data: messages } = await supabase
            .from('messages')
            .select('*')
            .in('match_id', matchIds.length > 0 ? matchIds : ['00000000-0000-0000-0000-000000000000'])
            .order('created_at', { ascending: true });
            
            // Load group conversation messages
            let groupMessages: MessageRow[] = [];
            let groupParticipantsMap = new Map<string, ConversationParticipant[]>();
            let groupFlashInfoMap = new Map<string, { message: string; venue: string; game_time: string }>();
            if (groupConvIds.length > 0) {
                const { data: gMsgs } = await supabase
                .from('messages')
                .select('*')
                .in('group_conversation_id', groupConvIds)
                .order('created_at', { ascending: true });
                groupMessages = (gMsgs as MessageRow[] | null) ?? [];
                
                // Load flash alert info for group conversations
                if (groupFlashAlertIds.length > 0) {
                    const { data: groupAlerts } = await supabase
                    .from('flash_alerts')
                    .select('*')
                    .in('id', groupFlashAlertIds);
                    (groupAlerts as { id: string; message: string; venue: string; game_time: string }[] | null)?.forEach((a) => {
                        groupFlashInfoMap.set(a.id, { message: a.message, venue: a.venue, game_time: a.game_time });
                    });
                }
                
                // Load all participants for each group conversation via the SECURITY DEFINER
                // function (RLS on the participants table only allows reading own rows).
                const activeByGroup = new Map<string, string[]>();
                const leftByGroup = new Map<string, Set<string>>();
                await Promise.all(groupConvIds.map(async (gId) => {
                    const { data: participants, error: pErr } = await supabase!
                    .rpc('get_group_participants', { p_group_conversation_id: gId });
                    if (pErr || !participants) return;
                    (participants as { user_id: string; left_at: string | null }[]).forEach((r) => {
                        if (r.left_at) {
                            let set = leftByGroup.get(gId);
                            if (!set) { set = new Set(); leftByGroup.set(gId, set); }
                            set.add(r.user_id);
                        } else {
                            let arr = activeByGroup.get(gId);
                            if (!arr) { arr = []; activeByGroup.set(gId, arr); }
                            arr.push(r.user_id);
                        }
                    });
                }));
                
                const allParticipantIds = new Set<string>();
                allParticipantIds.add(userId);
                groupCreatorIds.forEach((id) => allParticipantIds.add(id));
                activeByGroup.forEach((ids) => ids.forEach((id) => allParticipantIds.add(id)));
                // Also include creators from groupConvRows in case they have no participant row (legacy groups)
                (groupConvRows as { id: string; created_by: string }[] | null)?.forEach((g) => {
                    if (groupConvIds.includes(g.id)) allParticipantIds.add(g.created_by);
                });
                
                const { data: participantProfiles } = await supabase
                .from('profiles')
                .select('*')
                .in('id', Array.from(allParticipantIds));
                const participantProfileMap = new Map<string, ProfileRow>();
                (participantProfiles as ProfileRow[] | null)?.forEach((p) => participantProfileMap.set(p.id, p));
                
                // Build participants list per group conversation
                (groupConvRows as { id: string; flash_alert_id: string | null; created_by: string }[] | null)?.forEach((g) => {
                    if (!groupConvIds.includes(g.id)) return;
                    const departed = leftByGroup.get(g.id) ?? new Set<string>();
                    const participants: ConversationParticipant[] = [];
                    const activeIds = activeByGroup.get(g.id) ?? [];
                    // Include creator first (if not departed)
                    const memberIds = new Set<string>(activeIds);
                    memberIds.add(g.created_by);
                    memberIds.forEach((pid) => {
                        if (departed.has(pid)) return;
                        const p = participantProfileMap.get(pid);
                        if (p) {
                            participants.push({ id: p.id, name: p.name, photo: p.photo, isVip: p.is_vip });
                        }
                    });
                    groupParticipantsMap.set(g.id, participants);
                });
            }
            
            const otherUserIds = allMatches.map((m: MatchRow) =>
                                                m.user1_id === userId ? m.user2_id : m.user1_id
                                                );
            const { data: otherProfiles } = await supabase
            .from('profiles')
            .select('*')
            .in('id', otherUserIds);
            
            const profileMap = new Map<string, ProfileRow>();
            (otherProfiles as ProfileRow[] | null)?.forEach((p) => profileMap.set(p.id, p));
            
            const flashAlertIds = allMatches
            .map((m) => m.flash_alert_id)
            .filter((id): id is string => id !== null);
            let flashAlertMap = new Map<string, { message: string; venue: string; game_time: string }>();
            let myFlashResponseMap = new Map<string, string>();
            let allFlashResponsesMap = new Map<string, Map<string, string>>();
            if (flashAlertIds.length > 0) {
                const [flashAlertsRes, myFlashResponsesRes, allFlashResponsesRes] = await Promise.all([
                    supabase.from('flash_alerts').select('*').in('id', flashAlertIds),
                    supabase.from('flash_responses').select('*').in('flash_alert_id', flashAlertIds).eq('responder_id', userId),
                    supabase.from('flash_responses').select('*').in('flash_alert_id', flashAlertIds),
                ]);
                (flashAlertsRes.data as { id: string; message: string; venue: string; game_time: string }[] | null)?.forEach((a) => {
                    flashAlertMap.set(a.id, { message: a.message, venue: a.venue, game_time: a.game_time });
                });
                (myFlashResponsesRes.data as { flash_alert_id: string; responder_id: string; status: string }[] | null)?.forEach((r) => {
                    myFlashResponseMap.set(r.flash_alert_id, r.status);
                });
                (allFlashResponsesRes.data as { flash_alert_id: string; responder_id: string; status: string }[] | null)?.forEach((r) => {
                    let alertMap = allFlashResponsesMap.get(r.flash_alert_id);
                    if (!alertMap) { alertMap = new Map(); allFlashResponsesMap.set(r.flash_alert_id, alertMap); }
                    alertMap.set(r.responder_id, r.status);
                });
            }
            
            // Matches shown as pending request cards — exclude from conversations to avoid duplicates
            // Also exclude initiated matches still pending (sender shouldn't see them until accepted)
            const hiddenMatchIds = new Set(
                                           allMatches
                                           .filter((m: MatchRow) => {
                                               if (m.status !== 'pending') return false;
                                               // Pending match where I'm the recipient → shown as pending request card
                                               if (m.user2_id === userId) {
                                                   if (m.flash_alert_id && myFlashResponseMap.has(m.flash_alert_id)) return false;
                                                   return true;
                                               }
                                               // Pending match where I'm the initiator → hidden entirely until accepted
                                               if (m.user1_id === userId) return true;
                                               return false;
                                           })
                                           .map((m) => m.id)
                                           );
            
            const convs: ConversationWithMatch[] = allMatches
            .filter((m) => (m.flash_alert_id === null || !groupFlashAlertIds.includes(m.flash_alert_id)) && !hiddenMatchIds.has(m.id))
            .map((m: MatchRow) => {
                const otherId = m.user1_id === userId ? m.user2_id : m.user1_id;
                const otherProfile = profileMap.get(otherId);
                const matchMessages = (messages as MessageRow[] | null)
                ?.filter((msg) => msg.match_id === m.id)
                .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) || [];
                
                const flashInfo = m.flash_alert_id ? flashAlertMap.get(m.flash_alert_id) : undefined;
                
                return {
                    id: m.id,
                    matchId: m.id,
                    otherUserId: otherId,
                    playerId: otherId,
                    playerName: otherProfile?.name || 'Joueur',
                    playerPhoto: otherProfile?.photo ?? '',
                    playerIsVip: otherProfile?.is_vip ?? false,
                    playerAge: otherProfile ? (parseInt(otherProfile.age, 10) || 0) : undefined,
                    playerNeighborhood: otherProfile?.neighborhood || undefined,
                    playerSkill: (otherProfile?.skill as Player['skill']) ?? null,
                    playerEquipment: otherProfile?.equipment as Player['equipment'],
                    playerStyle: otherProfile?.style as Player['style'],
                    playerBio: otherProfile?.bio || undefined,
                    playerLatitude: otherProfile?.latitude ?? null,
                    playerLongitude: otherProfile?.longitude ?? null,
                    matchStatus: (m.status || 'pending') as 'pending' | 'accepted' | 'declined',
                    isInitiator: m.user1_id === userId,
                    createdAt: m.created_at,
                    flashAlertId: m.flash_alert_id ?? undefined,
                    flashMessage: flashInfo?.message ?? m.flash_message ?? undefined,
                    flashVenue: flashInfo?.venue ?? m.flash_venue ?? undefined,
                    flashTime: flashInfo?.game_time ?? m.flash_time ?? undefined,
                    flashResponseStatus: (m.flash_alert_id ? (myFlashResponseMap.get(m.flash_alert_id) as 'accepted' | 'declined' | null) ?? null : null),
                    responderResponseStatus: (m.flash_alert_id ? (allFlashResponsesMap.get(m.flash_alert_id)?.get(m.user2_id) as 'accepted' | 'declined' | null) ?? null : null),
                    lastActivity: matchMessages.length > 0
                    ? new Date(matchMessages[matchMessages.length - 1].created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                    : 'nouveau',
                    messages: matchMessages.map((msg) => ({
                        id: msg.id,
                        senderId: msg.sender_id === userId ? 'me' : otherId,
                        text: msg.text,
                        timestamp: new Date(msg.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                    })),
                };
            });
            
            const pending: PendingRequest[] = allMatches
            .filter((m: MatchRow) => {
                if (m.status !== 'pending' || m.user2_id !== userId) return false;
                if (m.flash_alert_id && myFlashResponseMap.has(m.flash_alert_id)) return false;
                return true;
            })
            .map((m: MatchRow) => {
                const otherId = m.user1_id;
                const otherProfile = profileMap.get(otherId);
                const flashInfo = m.flash_alert_id ? flashAlertMap.get(m.flash_alert_id) : undefined;
                return {
                    matchId: m.id,
                    player: otherProfile ? profileRowToPlayer(otherProfile, profile) : {
                        id: otherId, name: 'Joueur', age: 0, photo: '', neighborhood: '',
                        distanceKm: 0, skill: 'Beginner' as const, equipment: 'needs_board' as const,
                        style: 'casual' as const, isVip: false, bio: '',
                    },
                    createdAt: m.created_at,
                    flashAlertId: m.flash_alert_id ?? undefined,
                    flashMessage: flashInfo?.message,
                    flashVenue: flashInfo?.venue,
                    flashTime: flashInfo?.game_time,
                };
            });
            setPendingRequests(pending);
            
            // Add group conversations
            const groupConvs: ConversationWithMatch[] = groupConvIds.map((gId) => {
                const gRow = (groupConvRows as { id: string; flash_alert_id: string | null; created_by: string; title: string | null }[] | null)?.find((g) => g.id === gId);
                const participants = groupParticipantsMap.get(gId) ?? [];
                const gMsgs = groupMessages.filter((msg) => msg.group_conversation_id === gId);
                const flashInfo = gRow?.flash_alert_id ? groupFlashInfoMap.get(gRow.flash_alert_id) : undefined;
                const otherParticipants = participants.filter((p) => p.id !== userId);
                const groupName = gRow?.title || flashInfo?.message || otherParticipants.map((p) => p.name).join(', ') || t('group.defaultName');
                
                const groupCreatedAt = gMsgs[0]?.created_at || new Date().toISOString();
                return {
                    id: gId,
                    createdAt: groupCreatedAt,
                    matchId: '',
                    otherUserId: '',
                    playerId: '',
                    playerName: groupName,
                    playerPhoto: otherParticipants[0]?.photo ?? '',
                    playerIsVip: false,
                    isGroup: true,
                    participants,
                    matchStatus: 'accepted' as const,
                    isInitiator: gRow?.created_by === userId,
                    flashAlertId: gRow?.flash_alert_id ?? undefined,
                    flashMessage: flashInfo?.message,
                    flashVenue: flashInfo?.venue,
                    flashTime: flashInfo?.game_time,
                    lastActivity: gMsgs.length > 0
                    ? new Date(gMsgs[gMsgs.length - 1].created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                    : t('common.new'),
                    messages: gMsgs.map((msg) => {
                        const isSystem = msg.text.startsWith('__system__::');
                        const cleanText = isSystem ? msg.text.replace('__system__::', '') : msg.text;
                        return {
                            id: msg.id,
                            senderId: isSystem ? 'system' : msg.sender_id === userId ? 'me' : msg.sender_id,
                            text: cleanText,
                            timestamp: new Date(msg.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                        };
                    }),
                };
            });
            
            // Load admin broadcasts (visible to all users)
            const { data: broadcasts } = await supabase
            .from('admin_broadcasts')
            .select('id, sender_id, text, created_at')
            .order('created_at', { ascending: true });
            let broadcastRows = (broadcasts as { id: string; sender_id: string; text: string; created_at: string }[] | null) ?? [];
            const { data: dismissedIds } = await supabase
            .from('dismissed_broadcasts')
            .select('broadcast_id')
            .eq('user_id', session.user.id);
            const dismissedSet = new Set((dismissedIds as { broadcast_id: string }[] | null)?.map((d) => d.broadcast_id));
            broadcastRows = broadcastRows.filter((b) => !dismissedSet.has(b.id));
            let broadcastConvs: ConversationWithMatch[] = [];
            if (broadcastRows.length > 0 || isAdmin) {
                const adminId = broadcastRows.length > 0 ? broadcastRows[0].sender_id : session.user.id;
                const adminProfile = await supabase
                .from('profiles')
                .select('name, photo')
                .eq('id', adminId)
                .maybeSingle();
                const adminPhoto = (adminProfile.data as { name: string; photo: string } | null)?.photo ?? '';
                broadcastConvs = [{
                    id: 'admin-broadcasts',
                    matchId: '',
                    otherUserId: '',
                    playerId: '',
                    playerName: t('chats.announcements'),
                    playerPhoto: adminPhoto,
                    playerIsVip: false,
                    isBroadcast: true,
                    matchStatus: 'accepted',
                    isInitiator: isAdmin,
                    lastActivity: broadcastRows.length > 0
                    ? new Date(broadcastRows[broadcastRows.length - 1].created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                    : t('common.new'),
                    messages: broadcastRows.map((b) => ({
                        id: b.id,
                        senderId: b.sender_id === session.user.id ? 'me' : 'admin',
                        text: b.text,
                        timestamp: new Date(b.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                    })),
                }];
                if (broadcastRows.length > 0) {
                    (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', broadcastRows[broadcastRows.length - 1].created_at) : undefined);
                }
            }
            
            const allMsgs = [...(messages as MessageRow[] | null) ?? [], ...groupMessages];
            const allConvs = [...convs, ...groupConvs, ...broadcastConvs];
            
            allConvs.sort((a, b) => {
                if (a.isBroadcast && !b.isBroadcast) return -1;
                if (!a.isBroadcast && b.isBroadcast) return 1;
                const aLast = a.messages[a.messages.length - 1];
                const bLast = b.messages[b.messages.length - 1];
                const aTime = aLast ? new Date(allMsgs.find((m) => m.id === aLast.id)?.created_at || 0).getTime() : 0;
                const bTime = bLast ? new Date(allMsgs.find((m) => m.id === bLast.id)?.created_at || 0).getTime() : 0;
                // Fallback: use match/group creation time so newly accepted matches appear at top
                if (aTime === 0 && bTime === 0) {
                    const aCreated = new Date(a.createdAt ?? 0).getTime();
                    const bCreated = new Date(b.createdAt ?? 0).getTime();
                    return bCreated - aCreated;
                }
                // If one has messages and the other doesn't, the one without messages
                // is sorted by creation time vs the other's last message time
                if (aTime === 0) {
                    const aCreated = new Date(a.createdAt ?? 0).getTime();
                    return bTime - aCreated > 0 ? 1 : -1;
                }
                if (bTime === 0) {
                    const bCreated = new Date(b.createdAt ?? 0).getTime();
                    return aTime - bCreated > 0 ? -1 : 1;
                }
                return bTime - aTime;
            });
            
            setConversations(allConvs);
            // Seed the per-conversation message watermark so the fast poll only
            // fetches genuinely new messages instead of refetching all history.
            allMsgs.forEach((m) => {
                const key = m.group_conversation_id ?? m.match_id;
                if (!key) return;
                const prev = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get(key) : undefined);
                if (!prev || m.created_at > prev) (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(key, m.created_at) : undefined);
            });
        } finally {
            loadingConversationsRef.current = false;
        }
    }, [session, isAdmin, t]);
    
    useEffect(() => {
        if (profile) loadConversations();
    }, [profile, loadConversations]);
    
    // Count accepted responses on the user's own flash alerts (runs from any tab)
    const loadFlashResponses = useCallback(async () => {
        if (!supabase || !session?.user) return;
        const userId = session.user.id;
        const { data: myAlerts } = await supabase
        .from('flash_alerts')
        .select('id, game_type, scheduled_at')
        .eq('creator_id', userId);
        if (!myAlerts || myAlerts.length === 0) {
            rawFlashResponseCountRef.current = 0;
            setFlashResponseCount(0);
            return;
        }
        const alertRows = myAlerts as { id: string; game_type: string; scheduled_at: string | null }[];
        const alertIds = alertRows.map((a) => a.id);
        
        // For chouette alerts, exclude alerts that already have a group conversation (group formed)
        const { data: groupConvs } = await supabase
        .from('group_conversations')
        .select('flash_alert_id')
        .in('flash_alert_id', alertIds);
        const groupFormedAlertIds = new Set(
                                            (groupConvs as { flash_alert_id: string | null }[] | null)
                                            ?.map((g) => g.flash_alert_id)
                                            .filter((id): id is string => id !== null) ?? []
                                            );
        
        // For 1v1 alerts, exclude alerts that already have an accepted match (player selected)
        const { data: acceptedMatches } = await supabase
        .from('matches')
        .select('flash_alert_id')
        .in('flash_alert_id', alertIds)
        .eq('status', 'accepted');
        const matchedAlertIds = new Set(
                                        (acceptedMatches as { flash_alert_id: string | null }[] | null)
                                        ?.map((m) => m.flash_alert_id)
                                        .filter((id): id is string => id !== null) ?? []
                                        );
        
        // Only count responses on alerts that still need action and haven't expired
        const now = Date.now();
        const actionableAlertIds = alertRows
        .filter((a) => {
            if (groupFormedAlertIds.has(a.id) || matchedAlertIds.has(a.id)) return false;
            if ((a.game_type === '1v1' || a.game_type === 'chouette') && a.scheduled_at) {
                return now <= new Date(a.scheduled_at).getTime();
            }
            return true;
        })
        .map((a) => a.id);
        if (actionableAlertIds.length === 0) {
            rawFlashResponseCountRef.current = 0;
            setFlashResponseCount(0);
            return;
        }
        
        const { count } = await supabase
        .from('flash_responses')
        .select('*', { count: 'exact', head: true })
        .in('flash_alert_id', actionableAlertIds)
        .eq('status', 'accepted');
        const raw = count ?? 0;
        rawFlashResponseCountRef.current = raw;
        setFlashResponseCount(raw);
    }, [session]);
    
    useEffect(() => {
        if (profile) loadFlashResponses();
    }, [profile, loadFlashResponses]);
    
    // Polling fallback: recheck flash responses every 10s
    useEffect(() => {
        if (!profile) return;
        const interval = setInterval(() => loadFlashResponses(), 10000);
        return () => clearInterval(interval);
    }, [profile, loadFlashResponses]);
    
    // Load unseen flash alert count
    const loadFlashAlertCount = useCallback(async () => {
        if (!supabase || !session?.user) return;
        const userId = session.user.id;
        const { data: alerts } = await supabase
        .from('flash_alerts')
        .select('id, creator_id, radius_km, game_type, scheduled_at')
        .neq('creator_id', userId);
        if (!alerts || alerts.length === 0) {
            setFlashAlertCount(0);
            return;
        }
        const alertRows = alerts as { id: string; creator_id: string; radius_km: number; game_type: string; scheduled_at: string | null }[];
        
        // Fetch creator locations to filter by broadcast radius
        const creatorIds = [...new Set(alertRows.map((a) => a.creator_id))];
        const { data: creatorProfiles } = await supabase
        .from('profiles')
        .select('id, latitude, longitude')
        .in('id', creatorIds);
        const creatorLocMap = new Map<string, { latitude: number | null; longitude: number | null }>();
        (creatorProfiles as { id: string; latitude: number | null; longitude: number | null }[] | null)?.forEach((p) => {
            creatorLocMap.set(p.id, { latitude: p.latitude, longitude: p.longitude });
        });
        
        // Tournoi alerts are visible to invited participants regardless of distance
        const tournoiAlertIds = alertRows.filter((a) => a.game_type === 'tournoi').map((a) => a.id);
        let invitedTournoiAlertIds = new Set<string>();
        if (tournoiAlertIds.length > 0) {
            const { data: tpRows } = await supabase
            .from('tournament_participants')
            .select('flash_alert_id')
            .eq('user_id', userId)
            .in('flash_alert_id', tournoiAlertIds);
            (tpRows as { flash_alert_id: string }[] | null)?.forEach((tp) => invitedTournoiAlertIds.add(tp.flash_alert_id));
        }
        
        const now = Date.now();
        const myLat = profile?.latitude ?? null;
        const myLng = profile?.longitude ?? null;
        const inRangeAlertIds = alertRows
        .filter((a) => {
            if ((a.game_type === '1v1' || a.game_type === 'chouette') && a.scheduled_at) {
                if (now > new Date(a.scheduled_at).getTime()) return false;
            }
            if (a.game_type === 'tournoi') {
                if (!invitedTournoiAlertIds.has(a.id)) return false;
                // Tournoi: invited participants must also be within broadcast radius
                const creatorLoc = creatorLocMap.get(a.creator_id);
                if (myLat != null && myLng != null && creatorLoc?.latitude != null && creatorLoc?.longitude != null) {
                    return haversineKm(myLat, myLng, creatorLoc.latitude, creatorLoc.longitude) <= (a.radius_km ?? 5);
                }
                return true;
            }
            const creatorLoc = creatorLocMap.get(a.creator_id);
            if (myLat != null && myLng != null && creatorLoc?.latitude != null && creatorLoc?.longitude != null) {
                return haversineKm(myLat, myLng, creatorLoc.latitude, creatorLoc.longitude) <= (a.radius_km ?? 5);
            }
            return true;
        })
        .map((a) => a.id);
        
        if (inRangeAlertIds.length === 0) {
            setFlashAlertCount(0);
            return;
        }
        const { data: responses } = await supabase
        .from('flash_responses')
        .select('flash_alert_id')
        .eq('responder_id', userId)
        .in('flash_alert_id', inRangeAlertIds);
        const respondedIds = new Set((responses as { flash_alert_id: string }[] | null)?.map((r) => r.flash_alert_id));
        const { data: matched } = await supabase
        .from('matches')
        .select('flash_alert_id')
        .in('flash_alert_id', inRangeAlertIds)
        .eq('status', 'accepted');
        const matchedIds = new Set((matched as { flash_alert_id: string }[] | null)?.map((m) => m.flash_alert_id));
        const unseen = inRangeAlertIds.filter((id) => !respondedIds.has(id) && !matchedIds.has(id));
        setFlashAlertCount(unseen.length);
    }, [session, profile]);
    
    useEffect(() => {
        if (profile) loadFlashAlertCount();
    }, [profile, loadFlashAlertCount]);
    
    // Polling fallback: recheck flash alert count every 10s
    useEffect(() => {
        if (!profile) return;
        const interval = setInterval(() => loadFlashAlertCount(), 10000);
        return () => clearInterval(interval);
    }, [profile, loadFlashAlertCount]);
    
    // Load count of tournament alerts where qualified players = needed and bracket not yet drawn
    const loadTournamentReadyCount = useCallback(async () => {
        if (!supabase || !session?.user) return;
        const userId = session.user.id;
        
        // 1. Tournaments the user organized (ready to draw)
        const { data: organized } = await supabase
        .from('flash_alerts')
        .select('id, players_needed, creator_participates, bye_participates')
        .eq('creator_id', userId)
        .eq('game_type', 'tournoi');
        const organizedRows = (organized ?? []) as { id: string; players_needed: number; creator_participates: boolean | null; bye_participates: boolean | null }[];
        
        // 2. Tournaments the user is a participant in (invited)
        const { data: partiRows } = await supabase
        .from('tournament_participants')
        .select('flash_alert_id')
        .eq('user_id', userId);
        const partiAlertIds = (partiRows ?? []).map((r: { flash_alert_id: string }) => r.flash_alert_id);
        
        const allAlertIds = [...organizedRows.map((a) => a.id), ...partiAlertIds];
        if (allAlertIds.length === 0) {
            setTournamentReadyCount(0);
            return;
        }
        
        const [matchesRes, responsesRes] = await Promise.all([
            supabase.from('tournament_matches').select('flash_alert_id').in('flash_alert_id', allAlertIds),
            supabase.from('flash_responses').select('flash_alert_id, responder_id, status, created_at').in('flash_alert_id', allAlertIds).eq('status', 'accepted'),
        ]);
        
        const bracketByAlert = new Map<string, boolean>();
        (matchesRes.data as { flash_alert_id: string }[] | null)?.forEach((m) => {
            bracketByAlert.set(m.flash_alert_id, true);
        });
        
        const acceptedByAlert = new Map<string, { responder_id: string; created_at: string }[]>();
        (responsesRes.data as { flash_alert_id: string; responder_id: string; created_at: string }[] | null)?.forEach((r) => {
            const arr = acceptedByAlert.get(r.flash_alert_id) ?? [];
            arr.push(r);
            acceptedByAlert.set(r.flash_alert_id, arr);
        });
        
        const seen = seenTournamentsRef.current;
        let ready = 0;
        
        // Organizer: ready to draw (enough accepted, no bracket yet)
        for (const a of organizedRows) {
            if (bracketByAlert.get(a.id)) continue;
            const creatorPart = a.creator_participates ?? true;
            const byePart = a.bye_participates ?? false;
            let slotCount = a.players_needed;
            if (creatorPart) slotCount -= 1;
            if (byePart) slotCount -= 1;
            if (slotCount < 0) slotCount = 0;
            const accepted = (acceptedByAlert.get(a.id) ?? []).sort((x, y) => x.created_at.localeCompare(y.created_at));
            if (accepted.length >= slotCount) ready++;
        }
        
        // Participant: bracket has been drawn for a tournament they're in
        for (const alertId of partiAlertIds) {
            if (!bracketByAlert.get(alertId)) continue;
            if (seen.has(alertId)) continue;
            ready++;
        }
        
        setTournamentReadyCount(ready);
    }, [session]);
    
    useEffect(() => {
        if (profile) loadTournamentReadyCount();
    }, [profile, loadTournamentReadyCount]);
    
    useEffect(() => {
        if (!profile) return;
        const interval = setInterval(() => loadTournamentReadyCount(), 10000);
        return () => clearInterval(interval);
    }, [profile, loadTournamentReadyCount]);
    
    // Realtime: subscribe to new messages and match updates
    useEffect(() => {
        if (!supabase || !session?.user || !profile) return;
        let pendingReload: ReturnType<typeof setTimeout> | null = null;
        const debouncedReload = () => {
            if (pendingReload) clearTimeout(pendingReload);
            pendingReload = setTimeout(() => {
                pendingReload = null;
                loadConversations();
            }, 300);
        };
        
        // Fast path: append a single incoming message without reloading all conversations
        const handleNewMessage = (payload: { new: Record<string, unknown> } | null) => {
            const row = payload?.new as
            | { id: string; sender_id: string; text: string; created_at: string; match_id: string | null; group_conversation_id: string | null }
            | null;
            if (!row) return;
            const userId = session.user.id;
            // Skip our own messages — already handled optimistically in handleSendMessage
            if (row.sender_id === userId) return;
            // Find the conversation this message belongs to
            const convId = row.group_conversation_id ?? row.match_id ?? '';
            const isSystem = row.text.startsWith('__system__::');
            const cleanText = isSystem ? row.text.replace('__system__::', '') : row.text;
            const msg = {
                id: row.id,
                senderId: isSystem ? 'system' as const : row.sender_id === userId ? 'me' as const : row.sender_id,
                text: cleanText,
                timestamp: new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            };
            const convKey = row.group_conversation_id ?? row.match_id ?? '';
            if (convKey) (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(convKey, row.created_at) : undefined);
            // Check if we already have this conversation loaded — if so, the
            // optimistic append below is enough and we skip the expensive reload.
            const hasConv = conversationsRef.current.some(
                                                          (c) => c.isGroup ? c.id === convId : c.matchId === convId
                                                          );
            setConversations((prev) =>
                             prev.map((c) => {
                const matches = c.isGroup ? c.id === convId : c.matchId === convId;
                if (!matches) return c;
                if (c.messages.some((m) => m.id === row.id)) return c;
                return {
                    ...c,
                    messages: [...c.messages, msg],
                    lastActivity: msg.timestamp,
                };
            })
                             );
            // Only full-reload if the message belongs to a conversation we don't have
            // loaded yet (e.g. a freshly accepted match the recipient hasn't opened).
            if (!hasConv) debouncedReload();
        };
        
        const channel = supabase
        .channel('messages-realtime')
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'messages' },
            (payload) => { handleNewMessage(payload as { new: Record<string, unknown> } | null); }
            )
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'matches' },
            () => { debouncedReload(); loadFlashResponses(); }
            )
        .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'matches' },
            () => { debouncedReload(); loadFlashResponses(); }
            )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'flash_responses' },
            () => { loadFlashAlertCount(); loadFlashResponses(); loadTournamentReadyCount(); }
            )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'flash_alerts' },
            () => { loadFlashAlertCount(); loadFlashResponses(); loadTournamentReadyCount(); }
            )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'tournament_matches' },
            () => { loadTournamentReadyCount(); }
            )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'group_conversations' },
            () => { debouncedReload(); loadFlashResponses(); }
            )
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'admin_broadcasts' },
            (payload: { new: Record<string, unknown> } | null) => {
                const row = payload?.new as { id: string; sender_id: string; text: string; created_at: string } | null;
                if (!row) return;
                const userId = session.user.id;
                if (row.sender_id === userId) return;
                const msg = {
                    id: row.id,
                    senderId: 'admin' as const,
                    text: row.text,
                    timestamp: new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                };
                (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', row.created_at) : undefined);
                setConversations((prev) => {
                    const existing = prev.find((c) => c.isBroadcast);
                    if (existing) {
                        if (existing.messages.some((m) => m.id === row.id)) return prev;
                        return prev.map((c) =>
                                        c.isBroadcast
                                        ? { ...c, messages: [...c.messages, msg], lastActivity: msg.timestamp }
                                        : c
                                        );
                    }
                    // Broadcast conversation doesn't exist yet — create it
                    return [...prev, {
                        id: 'admin-broadcasts',
                        matchId: '',
                        otherUserId: '',
                        playerId: '',
                        playerName: t('chats.announcements'),
                        playerPhoto: '',
                        playerIsVip: false,
                        isBroadcast: true,
                        matchStatus: 'accepted' as const,
                        isInitiator: false,
                        lastActivity: msg.timestamp,
                        messages: [msg],
                    }];
                });
            }
            )
        .on(
            'postgres_changes',
            { event: 'DELETE', schema: 'public', table: 'admin_broadcasts' },
            (payload: { old: Record<string, unknown> } | null) => {
                const old = payload?.old as { id: string } | null;
                if (!old) return;
                setConversations((prev) =>
                                 prev.map((c) =>
                                          c.isBroadcast
                                          ? { ...c, messages: c.messages.filter((m) => m.id !== old.id) }
                                          : c
                                          )
                                 );
            }
            )
        .subscribe();
        
        return () => {
            if (pendingReload) clearTimeout(pendingReload);
            if (supabase) supabase.removeChannel(channel);
        };
    }, [session, profile, loadConversations, loadFlashAlertCount, loadFlashResponses, loadTournamentReadyCount]);
    
    // Reload conversations when switching to chats tab
    useEffect(() => {
        if (activeTab === 'chats' && profile) loadConversations();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, profile]);
    
    // Open conversation when pending flash alert ID is set and conversation appears
    useEffect(() => {
        if (!pendingOpenChatFlashAlertId) return;
        const conv = conversations.find((c) => c.flashAlertId === pendingOpenChatFlashAlertId);
        if (conv) {
            setInitialConversationId(conv.id);
            setPendingOpenChatFlashAlertId(null);
        }
    }, [pendingOpenChatFlashAlertId, conversations]);
    
    // Fast poll: check for incoming match requests and status changes.
    // Realtime can lag on mobile, so this ensures both the sender and recipient
    // see updates within 5 seconds.
    useEffect(() => {
        if (!supabase || !session?.user || !profile) return;
        const userId = session.user.id;
        const interval = setInterval(async () => {
            const sb = supabase;
            if (!sb) return;
            const convs = conversationsRef.current;
            
            // 1. As sender: check if my pending matches got accepted/declined
            const { data: mySentMatches } = await sb
            .from('matches')
            .select('id, status')
            .eq('user1_id', userId)
            .eq('is_group_match', false)
            .in('status', ['accepted', 'declined']);
            const acceptedIds = new Set((mySentMatches as { id: string; status: string }[] | null)?.map((m) => m.id) ?? []);
            // Check for newly accepted/declined matches that aren't in conversations yet
            // (initiated pending matches are hidden from the conversation list until accepted)
            const knownConvMatchIds = new Set(convs.map((c) => c.matchId).filter(Boolean));
            const staleSent = [...acceptedIds].some((id) => !knownConvMatchIds.has(id));
            
            // 2. As recipient: check for new pending matches I haven't seen yet
            const { data: myReceivedMatches } = await sb
            .from('matches')
            .select('id, status')
            .eq('user2_id', userId)
            .eq('is_group_match', false)
            .eq('status', 'pending');
            const receivedIds = new Set((myReceivedMatches as { id: string; status: string }[] | null)?.map((m) => m.id) ?? []);
            const knownIds = new Set(convs.map((c) => c.matchId).filter(Boolean));
            // Also check pending requests already shown
            const knownPendingIds = new Set(pendingRequestsRef.current.map((r) => r.matchId));
            const hasNewReceived = [...receivedIds].some((id) => !knownIds.has(id) && !knownPendingIds.has(id));
            
            if (staleSent || hasNewReceived) {
                loadConversations();
            }
        }, 5000);
        return () => clearInterval(interval);
    }, [supabase, session, profile, loadConversations]);
    
    // Polling fallback: reload conversations every 30s to catch group conversation changes
    // (paused while actively chatting to avoid disrupting the conversation)
    useEffect(() => {
        if (!profile) return;
        const interval = setInterval(() => {
            if (activeTab === 'chats' && initialConversationId) return;
            loadConversations();
        }, 30000);
        return () => clearInterval(interval);
    }, [profile, loadConversations, activeTab, initialConversationId]);
    
    // Background badge poll: fetch new messages across ALL conversations every 3s
    // when NOT actively chatting, so the unread badge updates quickly. Uses a
    // single global watermark (oldest per-conversation watermark) so the query
    // is tiny. RLS ensures we only see our own conversations' messages.
    useEffect(() => {
        if (!supabase || !session?.user || !profile) return;
        if (activeTab === 'chats' && initialConversationId) return;
        const userId = session.user.id;
        const interval = setInterval(async () => {
            const convs = conversationsRef.current;
            if (convs.length === 0) return;
            // Use the oldest per-conversation watermark as the global cutoff
            let cutoff = '';
            for (const c of convs) {
                const key = c.isGroup ? c.id : c.matchId;
                if (!key) continue;
                const wm = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get(key) : undefined);
                if (wm && (!cutoff || wm < cutoff)) cutoff = wm;
            }
            if (!cutoff) cutoff = '1970-01-01T00:00:00Z';
            const sb = supabase;
            if (!sb) return;
            // Check for new broadcasts since the broadcast watermark
            const bcastWm = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get('admin-broadcasts') : undefined) ?? '1970-01-01T00:00:00Z';
            const { data: newBcasts } = await sb
            .from('admin_broadcasts')
            .select('id, sender_id, text, created_at')
            .gt('created_at', bcastWm)
            .order('created_at', { ascending: true })
            .limit(20);
            const bcastRows = (newBcasts as { id: string; sender_id: string; text: string; created_at: string }[] | null) ?? [];
            if (bcastRows.length > 0) {
                const { data: dismissedBg } = await sb
                .from('dismissed_broadcasts')
                .select('broadcast_id')
                .eq('user_id', userId)
                .in('broadcast_id', bcastRows.map((r) => r.id));
                const dismissedBgSet = new Set((dismissedBg as { broadcast_id: string }[] | null)?.map((d) => d.broadcast_id));
                const visibleBcasts = bcastRows.filter((r) => !dismissedBgSet.has(r.id) && r.sender_id !== userId);
                if (visibleBcasts.length > 0) {
                    (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', bcastRows[bcastRows.length - 1].created_at) : undefined);
                    const bcastMsgs = visibleBcasts.map((r) => ({
                        id: r.id,
                        senderId: 'admin' as const,
                        text: r.text,
                        timestamp: new Date(r.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                    }));
                    setConversations((prev) => {
                        const existing = prev.find((c) => c.isBroadcast);
                        if (existing) {
                            const existingIds = new Set(existing.messages.map((m) => m.id));
                            const toAdd = bcastMsgs.filter((m) => !existingIds.has(m.id));
                            if (toAdd.length === 0) return prev;
                            return prev.map((c) =>
                                            c.isBroadcast
                                            ? { ...c, messages: [...c.messages, ...toAdd], lastActivity: toAdd[toAdd.length - 1].timestamp }
                                            : c
                                            );
                        }
                        return [...prev, {
                            id: 'admin-broadcasts',
                            matchId: '',
                            otherUserId: '',
                            playerId: '',
                            playerName: t('chats.announcements'),
                            playerPhoto: '',
                            playerIsVip: false,
                            isBroadcast: true,
                            matchStatus: 'accepted' as const,
                            isInitiator: false,
                            lastActivity: bcastMsgs[bcastMsgs.length - 1].timestamp,
                            messages: bcastMsgs,
                        }];
                    });
                } else {
                    (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', bcastRows[bcastRows.length - 1].created_at) : undefined);
                }
            }
            
            const { data: newMsgs } = await sb
            .from('messages')
            .select('id, sender_id, text, created_at, match_id, group_conversation_id')
            .gt('created_at', cutoff)
            .order('created_at', { ascending: true })
            .limit(50);
            if (!newMsgs || newMsgs.length === 0) return;
            const rows = newMsgs as MessageRow[];
            // Group new messages by conversation key
            const byConv = new Map<string, MessageRow[]>();
            for (const r of rows) {
                const key = r.group_conversation_id ?? r.match_id;
                if (!key) continue;
                let arr = byConv.get(key);
                if (!arr) { arr = []; byConv.set(key, arr); }
                arr.push(r);
            }
            setConversations((prev) =>
                             prev.map((c) => {
                const key = c.isGroup ? c.id : c.matchId;
                if (!key) return c;
                const batch = byConv.get(key);
                if (!batch) return c;
                const existingIds = new Set(c.messages.map((m) => m.id));
                const toAdd = batch
                .filter((r) => r.sender_id !== userId && !existingIds.has(r.id))
                .map((r) => {
                    const isSystem = r.text.startsWith('__system__::');
                    return {
                        id: r.id,
                        senderId: isSystem ? 'system' as const : r.sender_id,
                        text: isSystem ? r.text.replace('__system__::', '') : r.text,
                        timestamp: new Date(r.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                    };
                });
                if (toAdd.length === 0) return c;
                const lastBatch = batch[batch.length - 1];
                const prevWm = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get(key) : undefined);
                if (!prevWm || lastBatch.created_at > prevWm) (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(key, lastBatch.created_at) : undefined);
                return {
                    ...c,
                    messages: [...c.messages, ...toAdd],
                    lastActivity: toAdd[toAdd.length - 1].timestamp,
                };
            })
                             );
        }, 3000);
        return () => clearInterval(interval);
    }, [supabase, session, profile, activeTab, initialConversationId]);
    
    // Fast poll: fetch only messages newer than the last seen timestamp for the
    // open conversation (500ms). Realtime can lag several seconds; this makes
    // incoming 1v1 messages appear near-instantly. Uses a created_at watermark
    // so each request returns 0–1 rows (tiny payload) instead of refetching
    // the full history every tick.
    useEffect(() => {
        if (!supabase || !session?.user || !profile) return;
        if (activeTab !== 'chats' || !initialConversationId) return;
        const convId = initialConversationId;
        let watermark = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get(convId) : undefined) ?? '1970-01-01T00:00:00Z';
        const interval = setInterval(async () => {
            const conv = conversationsRef.current.find((c) => c.id === convId);
            if (!conv) return;
            const sb = supabase;
            if (!sb) return;
            const userId = session.user.id;
            
            if (conv.isBroadcast) {
                const { data: newBcasts } = await sb
                .from('admin_broadcasts')
                .select('id, sender_id, text, created_at')
                .gt('created_at', watermark)
                .order('created_at', { ascending: true })
                .limit(20);
                if (!newBcasts || (newBcasts as { id: string }[]).length === 0) return;
                const bRows = newBcasts as { id: string; sender_id: string; text: string; created_at: string }[];
                const { data: dismissedFast } = await sb
                .from('dismissed_broadcasts')
                .select('broadcast_id')
                .eq('user_id', userId)
                .in('broadcast_id', bRows.map((r) => r.id));
                const dismissedFastSet = new Set((dismissedFast as { broadcast_id: string }[] | null)?.map((d) => d.broadcast_id));
                const visibleBRows = bRows.filter((r) => !dismissedFastSet.has(r.id));
                watermark = bRows[bRows.length - 1].created_at;
                (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(convId, watermark) : undefined);
                const bMapped = visibleBRows
                .filter((r) => r.sender_id !== userId)
                .map((r) => ({
                    id: r.id,
                    senderId: 'admin' as const,
                    text: r.text,
                    timestamp: new Date(r.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                }));
                if (bMapped.length === 0) return;
                setConversations((prev) =>
                                 prev.map((c) => {
                    if (c.id !== convId) return c;
                    const existingIds = new Set(c.messages.map((m) => m.id));
                    const toAdd = bMapped.filter((m) => !existingIds.has(m.id));
                    if (toAdd.length === 0) return c;
                    return { ...c, messages: [...c.messages, ...toAdd], lastActivity: toAdd[toAdd.length - 1].timestamp };
                })
                                 );
                return;
            }
            
            const col = conv.isGroup ? 'group_conversation_id' : 'match_id';
            const val = conv.isGroup ? conv.id : conv.matchId;
            if (!val) return;
            const { data: newMsgs } = await sb
            .from('messages')
            .select('id, sender_id, text, created_at')
            .eq(col, val)
            .gt('created_at', watermark)
            .order('created_at', { ascending: true })
            .limit(20);
            if (!newMsgs || newMsgs.length === 0) return;
            watermark = (newMsgs as MessageRow[])[(newMsgs as MessageRow[]).length - 1].created_at;
            (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(convId, watermark) : undefined);
            const mapped = (newMsgs as MessageRow[])
            .filter((r) => {
                if (r.sender_id === userId) return false;
                return true;
            })
            .map((r) => {
                const isSystem = r.text.startsWith('__system__::');
                return {
                    id: r.id,
                    senderId: isSystem ? 'system' as const : r.sender_id,
                    text: isSystem ? r.text.replace('__system__::', '') : r.text,
                    timestamp: new Date(r.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                };
            });
            if (mapped.length === 0) return;
            setConversations((prev) =>
                             prev.map((c) => {
                if (c.id !== convId) return c;
                const existingIds = new Set(c.messages.map((m) => m.id));
                const toAdd = mapped.filter((m) => !existingIds.has(m.id));
                if (toAdd.length === 0) return c;
                return {
                    ...c,
                    messages: [...c.messages, ...toAdd],
                    lastActivity: toAdd[toAdd.length - 1].timestamp,
                };
            })
                             );
        }, 500);
        return () => clearInterval(interval);
    }, [supabase, session, profile, activeTab, initialConversationId]);
    
    // Sync seen flash responses baseline when visiting flash tab
    useEffect(() => {
        if (activeTab === 'flash') {
            const raw = rawFlashResponseCountRef.current;
            seenFlashResponseBaselineRef.current = raw;
            setFlashResponseCount(raw);
            if (session?.user) {
                try {
                    localStorage.setItem(`pips_seen_flash_responses_${session.user.id}`, String(raw));
                } catch { /* ignore */ }
            }
        }
    }, [activeTab, session]);
    
    // Clear tournament badge when visiting leaderboard tab
    useEffect(() => {
        if (activeTab !== 'leaderboard' || !session?.user) return;
        // Mark all drawn tournaments the user participates in as seen
        (async () => {
            if (!supabase) return;
            const { data: partiRows } = await supabase
            .from('tournament_participants')
            .select('flash_alert_id')
            .eq('user_id', session.user.id);
            const seen = new Set(seenTournamentsRef.current);
            (partiRows ?? []).forEach((r: { flash_alert_id: string }) => seen.add(r.flash_alert_id));
            seenTournamentsRef.current = seen;
            try {
                localStorage.setItem(`pips_seen_tournaments_${session.user.id}`, JSON.stringify(Array.from(seen)));
            } catch { /* ignore */ }
            setTournamentReadyCount(0);
        })();
    }, [activeTab, session, supabase]);
    
    const handleOnboardingComplete = async (p: UserProfile) => {
        if (!supabase || !session?.user) return;
        const { error } = await supabase.from('profiles').upsert({
            id: session.user.id,
            name: p.name,
            age: p.age,
            neighborhood: p.neighborhood,
            photo: p.photo,
            skill: p.skill,
            equipment: p.equipment,
            style: p.style,
            is_vip: false,
            bio: '',
            latitude: p.latitude ?? null,
            longitude: p.longitude ?? null,
            location_manual: p.locationManual ?? false,
            default_match_radius_km: p.defaultMatchRadiusKm ?? 10,
            gender: p.gender ?? null,
        });
        if (error) {
            setAuthError(t('errors.profileCreateError', { message: error.message }));
            return;
        }
        setProfile(p);
        setShowOnboarding(false);
        setShowSettings(false);
        setShowFilters(false);
        setShowContacts(false);
        setActiveTab('discover');
        loadPlayers();
    };
    
    const handleSendMessage = useCallback(async (conversationId: string, text: string) => {
        if (!supabase || !session?.user) return;
        const conv = conversationsRef.current.find((c) => c.id === conversationId);
        if (!conv) return;
        
        // optimistic update
        const tempId = `temp-${Date.now()}`;
        setConversations((prev) =>
                         prev.map((c) => {
            if (c.id !== conversationId) return c;
            return {
                ...c,
                messages: [...c.messages, { id: tempId, senderId: 'me', text, timestamp: "À l'instant" }],
                lastActivity: "À l'instant",
            };
        })
                         );
        
        if (conv.isBroadcast) {
            supabase
            .from('admin_broadcasts')
            .insert({ sender_id: session.user.id, text })
            .select('id, created_at')
            .single()
            .then(({ data, error }) => {
                if (error || !data) {
                    console.error('[broadcast] insert failed:', error);
                    setConversations((prev) =>
                                     prev.map((c) => {
                        if (c.id !== conversationId) return c;
                        return { ...c, messages: c.messages.filter((m) => m.id !== tempId) };
                    })
                                     );
                    return;
                }
                const row = data as { id: string; created_at: string };
                (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set('admin-broadcasts', row.created_at) : undefined);
                setConversations((prev) =>
                                 prev.map((c) => {
                    if (c.id !== conversationId) return c;
                    return {
                        ...c,
                        messages: c.messages.map((m) =>
                                                 m.id === tempId
                                                 ? { ...m, id: row.id, timestamp: new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }
                                                 : m
                                                 ),
                    };
                })
                                 );
            });
            return;
        }
        
        const insertData: { match_id?: string; group_conversation_id?: string; sender_id: string; text: string } = {
            sender_id: session.user.id,
            text,
        };
        if (conv.isGroup) {
            insertData.group_conversation_id = conv.id;
        } else {
            insertData.match_id = conv.matchId;
        }
        // Fire-and-forget: the optimistic message is already on screen.
        // On success, replace the temp message with the real DB row so the
        // watermark and dedup work correctly. Only roll back if the insert fails.
        supabase
        .from('messages')
        .insert(insertData)
        .select('id, created_at')
        .single()
        .then(({ data, error }) => {
            if (error || !data) {
                setConversations((prev) =>
                                 prev.map((c) => {
                    if (c.id !== conversationId) return c;
                    return { ...c, messages: c.messages.filter((m) => m.id !== tempId) };
                })
                                 );
                return;
            }
            const row = data as { id: string; created_at: string };
            if (!conv.isGroup && conv.otherUserId) {
                const senderName = profile?.name || "Un joueur";
                const pushUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push-notification?user_id=${encodeURIComponent(conv.otherUserId)}&title=${encodeURIComponent("Pips")}&body=${encodeURIComponent(`${senderName} : ${text}`)}&secret=pips-push-webhook-2026-secure&type=message`;
                fetch(pushUrl, { method: "GET" }).catch(() => {});
            }
            const key = conv.isGroup ? conv.id : conv.matchId;
            if (key) {
                const prev = (lastMsgTimestampRef?.current instanceof Map ? lastMsgTimestampRef.current.get(key) : undefined);
                if (!prev || row.created_at > prev) (lastMsgTimestampRef?.current instanceof Map || lastMsgTimestampRef?.current instanceof Set ? lastMsgTimestampRef.current.set(key, row.created_at) : undefined);
            }
            setConversations((prev) =>
                             prev.map((c) => {
                if (c.id !== conversationId) return c;
                return {
                    ...c,
                    messages: c.messages.map((m) =>
                                             m.id === tempId
                                             ? { ...m, id: row.id, timestamp: new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }
                                             : m
                                             ),
                };
            })
                             );
        });
    }, [session]);
    
    const handleConnect = useCallback(async (player: Player) => {
        if (!supabase || !session?.user) {
            setAuthError(t('errors.missingSession'));
            return;
        }
        const userId = session.user.id;
        
        // Show feedback immediately so the user knows the tap registered
        setConnectSuccess(true);
        setTimeout(() => setConnectSuccess(false), 3000);
        
        // Check if a classic (non-group) match already exists between these two players.
        // Use .limit(1) instead of .maybeSingle() because flash matches can co-exist
        // with classic matches, producing multiple rows and a PGRST116 error.
        const { data: existingRows } = await supabase
        .from('matches')
        .select('id, status')
        .eq('is_group_match', false)
        .or(`and(user1_id.eq.${userId},user2_id.eq.${player.id}),and(user1_id.eq.${player.id},user2_id.eq.${userId})`)
        .order('created_at', { ascending: false })
        .limit(1);
        
        const existing = (existingRows as MatchRow[] | null)?.[0] ?? null;
        
        let matchId: string;
        let isNewMatch = false;
        
        if (existing) {
            matchId = existing.id;
            // If the match is already accepted, open the conversation directly
            if (existing.status === 'accepted') {
                setInitialConversationId(matchId);
                setActiveTab('chats');
                return;
            }
        } else {
            const { data: newMatch, error } = await supabase
            .from('matches')
            .insert({ user1_id: userId, user2_id: player.id, status: 'pending' })
            .select('*')
            .single();
            if (error) {
                setAuthError(`Erreur création match: ${error.message} (code: ${error.code})`);
                return;
            }
            matchId = (newMatch as MatchRow).id;
            isNewMatch = true;
        }
        
        
        loadConversations();
    }, [session, profile, loadConversations]);
    
    const handleAcceptMatch = useCallback(async (matchId: string) => {
        if (!supabase || !session?.user) return;
        const conv = conversations.find((c) => c.id === matchId);
        if (conv?.flashAlertId && !conv.isInitiator) {
            const { data: existingResp } = await supabase
            .from('flash_responses')
            .select('id')
            .eq('flash_alert_id', conv.flashAlertId)
            .eq('responder_id', session.user.id)
            .maybeSingle();
            if (existingResp) {
                await supabase.from('flash_responses').update({ status: 'accepted' }).eq('id', (existingResp as { id: string }).id);
            } else {
                await supabase.from('flash_responses').insert({
                    flash_alert_id: conv.flashAlertId,
                    responder_id: session.user.id,
                    status: 'accepted',
                });
            }
            const { data: existingMatch } = await supabase
            .from('matches')
            .select('id')
            .eq('flash_alert_id', conv.flashAlertId)
            .eq('user2_id', session.user.id)
            .maybeSingle();
            if (!existingMatch) {
                const { data: flashAlert } = await supabase
                .from('flash_alerts')
                .select('game_type')
                .eq('id', conv.flashAlertId)
                .maybeSingle();
                const gameType = (flashAlert as { game_type: string } | null)?.game_type;
                if (gameType !== 'chouette' && gameType !== 'tournoi') {
                    await supabase.from('matches').insert({
                        user1_id: conv.otherUserId,
                        user2_id: session.user.id,
                        status: 'pending',
                        flash_alert_id: conv.flashAlertId,
                    });
                }
            }
            loadConversations();
        } else {
            const { data: matchRow } = await supabase
            .from('matches')
            .select('user1_id, user2_id, flash_alert_id, flash_venue')
            .eq('id', matchId)
            .maybeSingle();

            const { error } = await supabase.from('matches').update({ status: 'accepted' }).eq('id', matchId);
            if (!error) {
                const m = matchRow as { user1_id?: string; user2_id?: string; flash_alert_id?: string | null; flash_venue?: string | null } | null;
                const recipientId = m?.user1_id === session.user.id ? m?.user2_id : m?.user1_id;
                let venue = m?.flash_venue ?? null;
                if (!venue && m?.flash_alert_id) {
                    const { data: fa } = await supabase
                    .from('flash_alerts')
                    .select('venue')
                    .eq('id', m.flash_alert_id)
                    .maybeSingle();
                    venue = (fa as { venue?: string | null } | null)?.venue ?? null;
                }

                loadConversations();
            }
        }
    }, [session, profile, loadConversations, conversations]);
    
    const handleDeclineMatch = useCallback(async (matchId: string) => {
        if (!supabase || !session?.user) return;
        const conv = conversations.find((c) => c.id === matchId);
        if (conv?.flashAlertId && !conv.isInitiator) {
            const { data: existingResp } = await supabase
            .from('flash_responses')
            .select('id')
            .eq('flash_alert_id', conv.flashAlertId)
            .eq('responder_id', session.user.id)
            .maybeSingle();
            if (existingResp) {
                await supabase.from('flash_responses').update({ status: 'declined' }).eq('id', (existingResp as { id: string }).id);
            } else {
                await supabase.from('flash_responses').insert({
                    flash_alert_id: conv.flashAlertId,
                    responder_id: session.user.id,
                    status: 'declined',
                });
            }
            loadConversations();
        } else {
            await supabase.from('messages').delete().eq('match_id', matchId);
            const { error } = await supabase.from('matches').delete().eq('id', matchId);
            if (!error) {
                loadConversations();
            }
        }
    }, [session, loadConversations, conversations]);
    
    const handleOpenChat = useCallback((flashAlertId: string, conversationId?: string) => {
        if (conversationId) {
            setInitialConversationId(conversationId);
            setActiveTab('chats');
            loadConversations();
            return;
        }
        setPendingOpenChatFlashAlertId(flashAlertId);
        setActiveTab('chats');
        loadConversations();
    }, [loadConversations]);
    
    const handleSelectResponder = useCallback(async (alertId: string, responderId: string) => {
        if (!supabase || !session?.user) {
            return;
        }
        
        // Fetch the alert so we can snapshot its details onto the match before deleting it
        const { data: alert } = await supabase
        .from('flash_alerts')
        .select('game_type, message, venue, game_time')
        .eq('id', alertId)
        .maybeSingle();
        const alertRow = alert as { game_type: string; message: string; venue: string; game_time: string } | null;
        const gameType = alertRow?.game_type;
        const isGroup = gameType === 'chouette' || gameType === 'tournoi';
        
        const { data: existingMatch } = await supabase
        .from('matches')
        .select('id')
        .eq('flash_alert_id', alertId)
        .eq('user2_id', responderId)
        .eq('status', 'pending')
        .maybeSingle();
        
        let conversationId: string | null = null;
        const snapshot = {
            flash_message: alertRow?.message ?? null,
            flash_venue: alertRow?.venue ?? null,
            flash_time: alertRow?.game_time ?? null,
        };
        
        if (existingMatch) {
            const { error } = await supabase
            .from('matches')
            .update({ status: 'accepted', ...snapshot })
            .eq('id', (existingMatch as { id: string }).id);
            if (!error) {
                conversationId = (existingMatch as { id: string }).id;
            } else {
                console.error('[Match update error]:', error);
            }
        } else {
            const { data: newMatch, error: insertError } = await supabase
            .from('matches')
            .insert({
                user1_id: session.user.id,
                user2_id: responderId,
                status: 'accepted',
                flash_alert_id: alertId,
                ...snapshot,
            })
            .select('id')
            .single();
            if (newMatch) {
                conversationId = (newMatch as { id: string }).id;
            } else if (insertError) {
                console.error('[Match insert error]:', insertError);
            }
        }

        
        // For 1v1 alerts, delete the alert now that its details are snapshotted on the match
        if (conversationId && !isGroup) {
            try {
                await supabase
                .from('flash_responses')
                .update({ status: 'declined' })
                .eq('flash_alert_id', alertId)
                .neq('responder_id', responderId)
                .eq('status', 'accepted');
                await supabase
                .from('matches')
                .delete()
                .eq('flash_alert_id', alertId)
                .eq('status', 'pending')
                .neq('user2_id', responderId);
                await supabase.rpc('auto_decline_same_day_responses', {
                        p_alert_id: alertId,
                        p_responder_id: responderId,
                      });
                await applySameDayAlertExclusivity({
                  sourceAlertId: alertId,
                  actorId: session.user.id,
                  validatedPlayerIds: [responderId],
                });
                await supabase.from('flash_alerts').delete().eq('id', alertId);
            } catch (cleanupErr) {
                console.error('[Flash cleanup error]:', cleanupErr);
            }
        }
        
        if (conversationId) {
            setInitialConversationId(conversationId);
            setConversations((prev) =>
                             prev.map((c) =>
                                      c.matchId === conversationId
                                      ? { ...c, matchStatus: 'accepted' }
                                      : c
                                      )
                             );
            setPendingRequests((prev) => prev.filter((r) => r.matchId !== conversationId));
        }
        setActiveTab('chats');
        loadConversations();
    }, [session, loadConversations]);
    
    const handleDeleteConversation = useCallback(async (conversationId: string) => {
        if (!supabase || !session?.user) return;
        const conv = conversations.find((c) => (c.matchId && c.matchId.length > 0 ? c.matchId : c.id) === conversationId);
        if (conv?.isGroup) {
            await supabase.from('messages').delete().eq('group_conversation_id', conversationId);
            await supabase.from('group_conversations').delete().eq('id', conversationId);
        } else {
            await supabase.from('messages').delete().eq('match_id', conversationId);
            await supabase.from('matches').delete().eq('id', conversationId);
        }
        loadConversations();
    }, [session, loadConversations, conversations]);
    
    const handleDeleteBroadcastMessage = useCallback(async (messageId: string) => {
        if (!supabase || !session?.user) return;
        // Optimistic: remove from UI immediately
        setConversations((prev) =>
                         prev.map((c) =>
                                  c.isBroadcast
                                  ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) }
                                  : c
                                  )
                         );
        if (isAdmin) {
            // Admin: permanently delete the broadcast for everyone
            const { error } = await supabase
            .from('admin_broadcasts')
            .delete()
            .eq('id', messageId);
            if (error) {
                console.error('[broadcast] admin delete failed:', error);
            }
        } else {
            // Player: per-user dismissal — ignore duplicate-row errors
            const { error } = await supabase
            .from('dismissed_broadcasts')
            .insert({ user_id: session.user.id, broadcast_id: messageId });
            if (error && error.code !== '23505') {
                console.error('[broadcast] dismiss failed:', error);
            }
        }
    }, [session, isAdmin]);
    
    const handleLeaveGroupConversation = useCallback(async (groupConversationId: string) => {
        if (!supabase || !session?.user) return;
        const userId = session.user.id;
        
        // Fetch the user's name so we can announce the departure
        const { data: myProfile } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', userId)
        .maybeSingle();
        const myName = (myProfile as { name: string } | null)?.name ?? t('player.defaultName');
        
        // Insert a system message so remaining members are notified
        await supabase.from('messages').insert({
            group_conversation_id: groupConversationId,
            sender_id: userId,
            text: `__system__::${t('group.playerLeft', { name: myName })}`,
        });
        
        // Mark the user as having left
        const { data: existing } = await supabase
        .from('group_conversation_participants')
        .select('id')
        .eq('group_conversation_id', groupConversationId)
        .eq('user_id', userId)
        .maybeSingle();
        if (existing) {
            await supabase.from('group_conversation_participants')
            .update({ left_at: new Date().toISOString() })
            .eq('id', (existing as { id: string }).id);
        } else {
            await supabase.from('group_conversation_participants').insert({
                group_conversation_id: groupConversationId,
                user_id: userId,
                left_at: new Date().toISOString(),
            });
        }
        loadConversations();
    }, [session, loadConversations]);
    
    const handleSignOut = useCallback(async () => {
        if (!supabase) return;
        if (session?.user) {
            await unregisterPushNotifications(session.user.id);
        }
        await supabase.auth.signOut();
        setProfile(null);
        setProfileLoaded(false);
        setShowOnboarding(false);
        setConversations([]);
        setPlayers([]);
        setActiveTab('discover');
    }, []);
    
    const handleDeleteAccount = useCallback(async () => {
        if (!supabase || !session) return;
        try {
            if (session.user) {
                await unregisterPushNotifications(session.user.id);
            }
            const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`;
            const res = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json',
                },
            });
            if (!res.ok) throw new Error('failed');
            await supabase.auth.signOut();
            setProfile(null);
            setProfileLoaded(false);
            setShowOnboarding(false);
            setConversations([]);
            setPlayers([]);
            setActiveTab('discover');
        } catch {
            setAuthError(t('profile.deleteAccountError'));
        }
    }, [session, t]);
    
    const handleReportMessage = useCallback(async (msg: Message, conv: Conversation) => {
        if (!supabase || !session?.user) return;
        const reportedUserId = msg.senderId === 'system' || msg.senderId === 'me'
        ? null
        : conv.isGroup
        ? msg.senderId
        : conv.otherUserId;
        const { error } = await supabase
        .from('user_reports')
        .insert({
            reporter_id: session.user.id,
            reported_user_id: reportedUserId,
            reason: `Message inapproprié: "${msg.text.slice(0, 100)}"`,
            message_id: msg.id.startsWith('temp-') ? null : msg.id,
        });
        if (error) throw error;
    }, [session]);
    
    const handleReport = useCallback(async (player: Player, reason: string) => {
        if (!supabase || !session?.user) return;
        const { error } = await supabase
        .from('user_reports')
        .insert({
            reporter_id: session.user.id,
            reported_user_id: player.id,
            reason,
        });
        if (error) throw error;
    }, [session]);
    
    const handleBlock = useCallback(async (player: Player) => {
        if (!supabase || !session?.user) return;
        const { error } = await supabase
        .from('user_blocks')
        .insert({
            blocker_id: session.user.id,
            blocked_id: player.id,
        });
        if (error && !error.message.includes('duplicate')) throw error;
        setBlockedUserIds((prev) => new Set(prev).add(player.id));
    }, [session]);
    
    // Not ready yet
    if (!authReady) {
        return <div className="h-[100dvh] bg-white" />;
    }
    
    // Not authenticated
    if (!session) {
        return (
                <>
                <Login onAuthSuccess={async () => {
                    if (!supabase) return;
                    const { data } = await supabase.auth.getSession();
                    if (data.session) {
                        setSession(data.session);
                    } else {
                        const { data: refreshed } = await supabase.auth.refreshSession();
                        if (refreshed.session) setSession(refreshed.session);
                    }
                }} onOpenTerms={() => setShowTerms(true)} onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)} />
                {showTerms && <TermsOfService onBack={() => setShowTerms(false)} />}
                {showPrivacyPolicy && <PrivacyPolicy onBack={() => setShowPrivacyPolicy(false)} />}
                </>
                );
    }
    
    // Onboarding screen
    if (!profile || showOnboarding) {
        if (profileLoaded) {
            return <Onboarding onComplete={handleOnboardingComplete} existingProfile={profile} />;
        }
        return <div className="h-[100dvh] bg-white" />;
    }
    
    return (
            <div className="h-[100dvh] flex flex-col bg-white max-w-md mx-auto relative overflow-hidden">
            {authError && (
                           <div
                           className="absolute top-0 left-0 right-0 z-50 bg-[#1a2f42] text-white text-sm px-4 pb-3 text-center font-medium shadow-md"
                           onClick={() => setAuthError(null)}
                           style={{ cursor: 'pointer', paddingTop: 'max(env(safe-area-inset-top), 48px)' }}
                           >
                           {authError}
                           </div>
                           )}
            
            {/* Dark background for flash tab */}
            {activeTab === 'flash' && (
                                       <div className="absolute inset-0 bg-[#1a2f42]" />
                                       )}
            
            {/* Main content */}
            <div key={activeTab} className="flex-1 flex flex-col overflow-hidden animate-slide-up">
            {activeTab === 'discover' && (
                                          <Discover
                                          players={filteredPlayers}
                                          onPass={() => {}}
                                          onConnect={handleConnect}
                                          onReportBlock={(p) => setReportBlockPlayer(p)}
                                          savedIndex={discoverIndex}
                                          onIndexChange={setDiscoverIndex}
                                          isLoading={playersLoading}
                                         onOpenFilters={() => setShowFilters(true)}
                                         activeFilterCount={activeFilterCount}
                                         />
                                          )}
            {activeTab === 'chats' && (
                                       <Chats
                                       conversations={conversations}
                                       onSendMessage={handleSendMessage}
                                       initialConversationId={initialConversationId}
                                       onInitialConsumed={() => {}}
                                       onActiveConversationChange={(id) => setInitialConversationId(id)}
                                       onDeleteConversation={handleDeleteConversation}
                                       onLeaveGroupConversation={handleLeaveGroupConversation}
                                       onDeleteBroadcastMessage={handleDeleteBroadcastMessage}
                                       onReportMessage={handleReportMessage}
                                       isAdmin={isAdmin}
                                       />
                                       )}
            {activeTab === 'players' && (
                                         <MatchRequests
                                         requests={pendingRequests}
                                         onAccept={handleAcceptMatch}
                                         onDecline={handleDeclineMatch}
                                         onBack={() => setActiveTab('discover')}
                                         />
                                         )}
            {activeTab === 'leaderboard' && <Leaderboard sessionUserId={session.user.id} />}
            {activeTab === 'flash' && (
                                       <FlashTable
                                       key={`flash-${flashRefreshSignal}`}
                                       profile={profile}
                                       sessionUserId={session.user.id}
                                       refreshTrigger={flashRefreshSignal}
                                       onOpenChat={handleOpenChat}
                                       onSelectResponder={handleSelectResponder}
                                       onNewResponse={() => {}}
                                       />
                                       )}
            {activeTab === 'profile' && (
                                         <ProfilePage
                                         profile={profile}
                                         onEditProfile={() => setShowOnboarding(true)}
                                         onPhotoChange={async (newPhoto) => {
                                             setProfile((prev) => prev ? { ...prev, photo: newPhoto } : prev);
                                             if (supabase && session?.user) {
                                                 const { error } = await supabase.from('profiles').update({ photo: newPhoto }).eq('id', session.user.id);
                                                 if (error) console.error('Photo update failed:', error.message);
                                             }
                                         }}
                                         onOpenContacts={() => setShowContacts(true)}
                                         isAdmin={isAdmin}
                                         onOpenAdmin={() => setShowAdmin(true)}
                                         onOpenSettings={() => setShowSettings(true)}
                                         />
                                         )}
            </div>
            
            {/* Profile icon — top-right on discover, flash, players, chats (list), leaderboard */}
            {['discover', 'flash', 'players', 'leaderboard'].includes(activeTab) && (
                                                                                     <>
                                                                                     {showFlashBroadcast && (
                                                                                                             <button
                                                                                                             onClick={() => setShowFlashBroadcast(false)}
                                                                                                             className="absolute top-12 right-16 z-[60] w-10 h-10 rounded-full bg-white/90 flex items-center justify-center card-shadow active:scale-90 transition-transform"
                                                                                                             aria-label={t('common.close')}
                                                                                                             >
                                                                                                             <X className="text-[#2c4a63]/80" size={20} />
                                                                                                             </button>
                                                                                                             )}
                                                                                     <button
                                                                                     onClick={() => setActiveTab('profile')}
                                                                                     className="absolute top-12 right-4 z-[60] w-10 h-10 rounded-full bg-surface-900 flex items-center justify-center card-shadow active:scale-90 transition-transform"
                                                                                     aria-label={t('nav.profile')}
                                                                                     >
                                                                                     <User className="text-white" size={20} strokeWidth={2.5} />
                                                                                     </button>
                                                                                     </>
                                                                                     )}
            {activeTab === 'chats' && !initialConversationId && (
                                                                 <>
                                                                 {showFlashBroadcast && (
                                                                                         <button
                                                                                         onClick={() => setShowFlashBroadcast(false)}
                                                                                         className="absolute top-12 right-16 z-[60] w-10 h-10 rounded-full bg-white/90 flex items-center justify-center card-shadow active:scale-90 transition-transform"
                                                                                         aria-label={t('common.close')}
                                                                                         >
                                                                                         <X className="text-[#2c4a63]/80" size={20} />
                                                                                         </button>
                                                                                         )}
                                                                 <button
                                                                 onClick={() => setActiveTab('profile')}
                                                                 className="absolute top-12 right-4 z-[60] w-10 h-10 rounded-full bg-surface-900 flex items-center justify-center card-shadow active:scale-90 transition-transform"
                                                                 aria-label={t('nav.profile')}
                                                                 >
                                                                 <User className="text-white" size={20} strokeWidth={2.5} />
                                                                 </button>
                                                                 </>
                                                                 )}
            
            {/* Bottom nav */}
            <BottomNav
            activeTab={activeTab}
            onTabChange={setActiveTab}
            chatCount={unseenChatCount}
            flashCount={flashAlertCount}
            flashResponseCount={flashResponseCount}
            tournamentReadyCount={tournamentReadyCount}
            playerRequestCount={pendingRequests.length}
            />
            
            {/* Flash broadcast modal */}
            {showFlashBroadcast && (
                                    <FlashBroadcastModal
                                    sessionUserId={session.user.id}
                                    onClose={() => setShowFlashBroadcast(false)}
                                    onBroadcastComplete={() => {
                                        setShowFlashBroadcast(false);
                                        setFlashSuccess(true);
                                        setTimeout(() => setFlashSuccess(false), 4000);
                                        loadConversations();
                                    }}
                                    />
                                    )}
            
            {/* Flash success toast */}
            {flashSuccess && (
                              <div className="absolute top-20 left-5 right-5 z-40 px-4 py-3 rounded-2xl bg-accent-green text-white font-medium flex items-center gap-2 animate-slide-up card-shadow-lg">
                              <Check size={18} className="shrink-0" />
                              {t('flash.broadcastSuccess')}
                              </div>
                              )}
            
            {/* Connect success toast */}
            {connectSuccess && (
                                <div className="absolute top-20 left-5 right-5 z-40 px-4 py-3 rounded-2xl bg-accent-cyan text-white font-medium flex items-center gap-2 animate-slide-up card-shadow-lg">
                                <Check size={18} className="shrink-0" />
                                {t('discover.matchRequestSent')}
                                </div>
                                )}
            
            
            
            {showPrivacyPolicy && (
                                   <PrivacyPolicy onBack={() => setShowPrivacyPolicy(false)} />
                                   )}
            
            {showTerms && (
                           <TermsOfService onBack={() => setShowTerms(false)} />
                           )}
            
            {showAdmin && (
                           <AdminDashboard onBack={() => setShowAdmin(false)} />
                           )}
            
            {showContacts && (
                              <div className="fixed inset-0 z-50 bg-[#dbeaf4] flex flex-col animate-slide-up">
                              <Contacts
                              sessionUserId={session.user.id}
                              onBack={() => setShowContacts(false)}
                              />
                              </div>
                              )}
            
            {showSettings && (
                              <Settings
                              sessionUserId={session.user.id}
                              onBack={() => setShowSettings(false)}
                              onOpenPrivacyPolicy={() => { setShowSettings(false); setShowPrivacyPolicy(true); }}
                              onOpenTerms={() => { setShowSettings(false); setShowTerms(true); }}
                              onSignOut={handleSignOut}
                              onDeleteAccount={handleDeleteAccount}
                              />
                              )}
            
            {showFilters && (
                             <FilterModal
                             filters={profileFilters}
                             onChange={setProfileFilters}
                             onClose={() => setShowFilters(false)}
                             />
                             )}
            
            {reportBlockPlayer && (
                                   <ReportBlockModal
                                   player={reportBlockPlayer}
                                   onClose={() => setReportBlockPlayer(null)}
                                   onReport={handleReport}
                                   onBlock={handleBlock}
                                   />
                                   )}
            </div>
            );
}

          export default App;
