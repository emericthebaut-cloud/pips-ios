export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
export type EquipmentStatus = 'has_board' | 'needs_board';
export type StylePreference = 'casual' | 'competitive' | 'both';
export type Gender = 'male' | 'female';
export type TabId = 'discover' | 'flash' | 'chats' | 'players' | 'leaderboard' | 'profile';

export interface Player {
  id: string;
  name: string;
  age: number;
  photo: string;
  neighborhood: string;
  distanceKm: number;
  skill: SkillLevel | null;
  equipment: EquipmentStatus;
  style: StylePreference;
  isVip: boolean;
  bio: string;
  gender?: Gender | null;
}

export interface FlashAlertResponder {
  responderId: string;
  name: string;
  photo: string;
  isVip: boolean;
  skill: SkillLevel | null;
  equipment: EquipmentStatus;
  style: StylePreference;
  matchId: string;
}

export interface TournamentParticipantInfo {
  email: string;
  userId: string | null;
  name: string | null;
  photo: string | null;
  found: boolean;
  acceptedAt?: string | null;
}

export interface FlashAlert {
  id: string;
  playerId: string;
  playerName: string;
  playerPhoto: string;
  isVip: boolean;
  skill: SkillLevel | null;
  equipment: EquipmentStatus;
  style: StylePreference;
  message: string;
  venue: string;
  time: string;
  scheduledAt?: string | null;
  minutesAgo: number;
  responses: number;
  playersNeeded: number;
  acceptedCount: number;
  myResponseStatus: 'pending' | 'accepted' | 'declined' | null;
  isCreator: boolean;
  gameType: string;
  radiusKm: number;
  distanceKm?: number | null;
  acceptedResponders?: FlashAlertResponder[];
  matchedResponderId?: string | null;
  tournamentParticipants?: TournamentParticipantInfo[];
  tournamentDeclinedIds?: string[];
  creatorParticipates?: boolean;
  tournamentName?: string | null;
}

export type FlashResponseStatus = 'pending' | 'accepted' | 'declined';

export interface Message {
  id: string;
  senderId: string;
  text: string;
  timestamp: string;
}

export interface ConversationParticipant {
  id: string;
  name: string;
  photo: string;
  isVip: boolean;
}

export type MatchStatus = 'pending' | 'accepted' | 'declined';

export interface Conversation {
  id: string;
  playerId: string;
  playerName: string;
  playerPhoto: string;
  playerIsVip: boolean;
  isGroup?: boolean;
  participants?: ConversationParticipant[];
  messages: Message[];
  lastActivity: string;
  matchStatus?: MatchStatus;
  isInitiator?: boolean;
  matchId?: string;
  flashAlertId?: string;
  flashMessage?: string;
  flashVenue?: string;
  flashTime?: string;
  flashResponseStatus?: 'accepted' | 'declined' | null;
  responderResponseStatus?: 'accepted' | 'declined' | null;
  isBroadcast?: boolean;
  createdAt?: string;
  playerAge?: number;
  playerNeighborhood?: string;
  playerSkill?: SkillLevel | null;
  playerEquipment?: EquipmentStatus;
  playerStyle?: StylePreference;
  playerBio?: string;
  playerLatitude?: number | null;
  playerLongitude?: number | null;
}

export interface UserProfile {
  name: string;
  age: string;
  neighborhood: string;
  skill: SkillLevel | null;
  equipment: EquipmentStatus;
  style: StylePreference;
  photo: string;
  isVip: boolean;
  latitude?: number | null;
  longitude?: number | null;
  locationManual?: boolean;
  defaultMatchRadiusKm?: number;
  gender?: Gender | null;
}
