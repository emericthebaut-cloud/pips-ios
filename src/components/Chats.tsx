import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Conversation, Message, ConversationParticipant } from '@/types';
import { ArrowLeft, Send, MapPin, Clock, Users, Check, X, Bell, Zap, Trash2, LogOut, Megaphone, MapPin as LocationIcon, Flag, AlertCircle, Loader2 } from 'lucide-react';
import { SkillBadge, StyleBadge, EquipmentBadge } from '@/components/Badges';
import { moderateText } from '@/lib/moderateText';
import { supabase } from '@/lib/supabase';

interface ChatsProps {
  conversations: Conversation[];
  onSendMessage: (conversationId: string, text: string) => void;
  initialConversationId?: string | null;
  onInitialConsumed?: () => void;
  onActiveConversationChange?: (conversationId: string | null) => void;
  onDeleteConversation?: (matchId: string) => void;
  onLeaveGroupConversation?: (groupConversationId: string) => void;
  onDeleteBroadcastMessage?: (messageId: string) => void;
  onReportMessage?: (message: Message, conversation: Conversation) => void;
  isAdmin?: boolean;
}

export function Chats({ conversations, onSendMessage, initialConversationId, onInitialConsumed, onActiveConversationChange, onDeleteConversation, onLeaveGroupConversation, onDeleteBroadcastMessage, onReportMessage, isAdmin }: ChatsProps) {
  const { t } = useTranslation();
  const [activeId, setActiveIdState] = useState<string | null>(initialConversationId ?? null);
  const [draft, setDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [confirmDeleteBroadcastId, setConfirmDeleteBroadcastId] = useState<string | null>(null);
  const [showProfileOverlay, setShowProfileOverlay] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reportMsg, setReportMsg] = useState<Message | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const initialConsumedRef = useRef(false);

  const setActiveId = (id: string | null) => {
    setActiveIdState(id);
    onActiveConversationChange?.(id);
  };

  useEffect(() => {
    if (initialConversationId && !initialConsumedRef.current) {
      setActiveIdState(initialConversationId);
      initialConsumedRef.current = true;
      onActiveConversationChange?.(initialConversationId);
      onInitialConsumed?.();
    } else if (initialConversationId && initialConversationId !== activeId) {
      setActiveIdState(initialConversationId);
      onActiveConversationChange?.(initialConversationId);
    }
  }, [initialConversationId, onInitialConsumed, onActiveConversationChange, activeId]);

  const activeConversation = conversations.find((c) => c.id === activeId);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length]);

  const handleSend = async () => {
    if (!draft.trim() || !activeId) return;
    setMessageError(null);
    setSending(true);
    const result = await moderateText(draft.trim());
    setSending(false);
    if (!result.approved) {
      setMessageError(t('moderation.messageBlocked'));
      return;
    }
    onSendMessage(activeId, draft.trim());
    setDraft('');
  };

  const handleReportMessage = async () => {
    if (!reportMsg || !onReportMessage) return;
    const conv = activeConversation;
    if (!conv) return;
    setReporting(true);
    try {
      onReportMessage(reportMsg, conv);
      setReportDone(true);
      setTimeout(() => { setReportMsg(null); setReportDone(false); }, 1200);
    } catch {
      setMessageError(t('moderation.reportMessageError'));
    } finally {
      setReporting(false);
    }
  };

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startLongPress = (msg: Message) => {
    if (msg.senderId === 'me' || msg.senderId === 'system' || msg.id.startsWith('temp-')) return;
    longPressTimer.current = setTimeout(() => {
      setReportMsg(msg);
    }, 500);
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const getSenderInfo = (msg: Message, conv: Conversation): { name: string; photo: string } | null => {
    if (msg.senderId === 'me') return null;
    if (msg.senderId === 'system') return null;
    if (conv.isGroup && conv.participants) {
      const p = conv.participants.find((part) => part.id === msg.senderId);
      if (p) return { name: p.name, photo: p.photo };
    }
    return { name: conv.playerName, photo: conv.playerPhoto };
  };

  if (activeConversation) {
    const isGroup = activeConversation.isGroup;
    const isBroadcast = activeConversation.isBroadcast;
    const groupTitle = isGroup && activeConversation.participants
      ? activeConversation.participants.map((p) => p.name).join(', ')
      : activeConversation.playerName;
    const matchPending = activeConversation.matchStatus === 'pending';
    const matchDeclined = activeConversation.matchStatus === 'declined';
    const isInitiator = activeConversation.isInitiator;
    const canChat = isBroadcast || activeConversation.matchStatus === 'accepted';

    return (
      <div className="flex-1 flex flex-col min-h-0">
        {/* Chat header */}
        <div className="px-4 pt-12 pb-3 border-b border-surface-300 glass sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveId(null)}
              className="w-9 h-9 rounded-full bg-white border border-surface-300 flex items-center justify-center active:scale-90 transition-transform card-shadow"
            >
              <ArrowLeft className="text-surface-400" size={20} />
            </button>

            {/* Avatar(s) */}
            {isBroadcast ? (
              <div className="w-10 h-10 rounded-full bg-brand-600 flex items-center justify-center shrink-0">
                <Megaphone className="text-white" size={20} />
              </div>
            ) : isGroup && activeConversation.participants ? (
              <div className="relative w-10 h-10 shrink-0">
                {activeConversation.participants.slice(0, 2).map((p, i) => (
                  <img
                    key={p.id}
                    src={p.photo}
                    alt=""
                    loading="lazy"
                    className={`absolute rounded-full object-cover border-2 border-white ${
                      i === 0 ? 'w-7 h-7 top-0 left-0 z-10' : 'w-7 h-7 bottom-0 right-0 z-0'
                    }`}
                  />
                ))}
                {activeConversation.participants.length > 2 && (
                  <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-brand-600 border-2 border-white flex items-center justify-center z-20">
                    <span className="text-[8px] font-bold text-white leading-none">+{activeConversation.participants.length - 2}</span>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => setShowProfileOverlay(true)}
                className="shrink-0 active:scale-95 transition-transform"
              >
                <img src={activeConversation.playerPhoto} alt="" className="w-10 h-10 rounded-full object-cover" />
              </button>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-bold text-surface-900 truncate">{isGroup ? activeConversation.playerName : groupTitle}</p>
                {isGroup ? (
                  <span className="flex items-center gap-0.5 text-[10px] font-semibold text-brand-600 shrink-0">
                    <Users size={11} />
                    {activeConversation.participants?.length ?? 0}
                  </span>
                ) : null}
              </div>
              {isBroadcast ? (
                <p className="text-xs text-brand-600 font-medium">{t('chats.broadcastSubtitle')}</p>
              ) : isGroup ? (
                <p className="text-xs text-surface-400 truncate">{groupTitle}</p>
              ) : activeConversation.flashMessage ? (
                <p className="text-xs text-accent-yellow font-medium truncate flex items-center gap-1">
                  <Zap size={11} className="shrink-0" />
                  {activeConversation.flashMessage}
                </p>
              ) : matchPending ? (
                <p className="text-xs text-accent-cyan font-medium">
                  {isInitiator
                    ? (activeConversation.responderResponseStatus === 'accepted'
                      ? t('chats.acceptedClickToMatch')
                      : activeConversation.responderResponseStatus === 'declined'
                        ? t('chats.hasRefused')
                        : t('chats.waitingResponse'))
                    : activeConversation.flashResponseStatus === 'accepted'
                      ? t('chats.waitingSelection')
                      : activeConversation.flashResponseStatus === 'declined'
                        ? t('chats.flashRefused')
                        : t('chats.newRequest')}
                </p>
              ) : matchDeclined ? (
                <p className="text-xs text-accent-coral font-medium">{t('chats.requestDeclined')}</p>
              ) : canChat ? (
                <p className="text-xs text-accent-green">{t('chats.online')}</p>
              ) : (
                <p className="text-xs text-surface-400">{t('chats.conversation')}</p>
              )}
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4 space-y-3 bg-surface-100 min-h-0">
          {activeConversation.messages.map((msg) => {
            const isMe = msg.senderId === 'me';
            const isSystem = msg.senderId === 'system';
            const sender = getSenderInfo(msg, activeConversation);

            if (isSystem) {
              return (
                <div key={msg.id} className="flex justify-center">
                  <div className="max-w-[85%] px-3 py-2 rounded-xl bg-brand-50 border border-brand-100 text-center">
                    <p className="text-xs text-brand-700 leading-relaxed">{msg.text}</p>
                    <p className="text-[9px] text-surface-400 mt-0.5">{msg.timestamp}</p>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`flex ${isMe ? 'justify-end' : 'justify-start'} group/bmsg`}
                onTouchStart={() => startLongPress(msg)}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
              >
                {!isMe && (
                  isBroadcast ? (
                    <div className="w-8 h-8 rounded-full bg-brand-600 flex items-center justify-center mr-2 mt-0.5 shrink-0">
                      <Megaphone className="text-white" size={16} />
                    </div>
                  ) : (
                    <img
                      src={sender?.photo ?? activeConversation.playerPhoto}
                      alt=""
                      loading="lazy"
                      className="w-8 h-8 rounded-full object-cover mr-2 mt-0.5 shrink-0"
                    />
                  )
                )}
                <div
                  className={`max-w-[75%] px-4 py-2.5 rounded-2xl ${
                    isMe
                      ? 'bg-brand-600 text-white rounded-br-md font-medium card-shadow'
                      : 'bg-white text-surface-900 rounded-bl-md border border-surface-300 card-shadow'
                  } relative`}
                >
                  {!isMe && !msg.id.startsWith('temp-') && onReportMessage && (
                    <button
                      onClick={() => setReportMsg(msg)}
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border border-surface-300 flex items-center justify-center active:scale-90 transition-transform card-shadow opacity-0 group-hover/bmsg:opacity-100 transition-opacity"
                      aria-label={t('moderation.reportMessage')}
                    >
                      <Flag className="text-surface-400" size={12} />
                    </button>
                  )}
                  {isGroup && !isMe && sender && (
                    <p className="text-[10px] font-bold text-brand-600 mb-0.5">{sender.name}</p>
                  )}
                  <p className="text-sm leading-relaxed">{msg.text}</p>
                  <p className={`text-[10px] mt-1 ${isMe ? 'text-white/60' : 'text-surface-400'}`}>{msg.timestamp}</p>
                </div>
                {isBroadcast && onDeleteBroadcastMessage && !msg.id.startsWith('temp-') && (
                  <button
                    onClick={() => setConfirmDeleteBroadcastId(msg.id)}
                    className="self-center ml-1 w-7 h-7 rounded-full flex items-center justify-center text-surface-300 active:scale-90 transition-transform shrink-0"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            );
          })}
          {activeConversation.messages.length === 0 && isBroadcast && isAdmin && (
            <div className="flex flex-col items-center justify-center py-8 px-4">
              <div className="w-16 h-16 rounded-full bg-brand-50 flex items-center justify-center mb-3">
                <Megaphone className="text-brand-600" size={28} />
              </div>
              <p className="text-center font-bold text-surface-900 mb-1">{t('chats.broadcastEmptyTitle')}</p>
              <p className="text-center text-sm text-surface-400 leading-relaxed">{t('chats.broadcastEmptyDesc')}</p>
            </div>
          )}
          {matchPending && (
            <div className="flex flex-col items-center justify-center py-8 px-4">
              {activeConversation.flashAlertId ? (
                <div className="w-full max-w-sm">
                  <div className="flex items-center justify-center w-16 h-16 rounded-full bg-accent-yellow/10 mx-auto mb-3">
                    <Zap className="text-accent-yellow" size={28} />
                  </div>
                  <p className="text-center font-bold text-surface-900 mb-1">{t('chats.createGameLabel')}</p>
                  {activeConversation.flashMessage && (
                    <p className="text-center text-sm text-surface-400 leading-relaxed mb-3">
                      {activeConversation.flashMessage}
                    </p>
                  )}
                  <div className="flex items-center justify-center gap-4 text-xs text-surface-400 mb-4">
                    {activeConversation.flashVenue && (
                      <span className="flex items-center gap-1">
                        <MapPin size={12} />
                        {activeConversation.flashVenue}
                      </span>
                    )}
                    {activeConversation.flashTime && (
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        {activeConversation.flashTime}
                      </span>
                    )}
                  </div>
                  {isInitiator ? (
                    activeConversation.responderResponseStatus === 'accepted' ? (
                      <>
                        <p className="text-center text-sm text-surface-400 leading-relaxed mb-4">
                          {t('chats.acceptedAlertChoice', { name: activeConversation.playerName })}
                        </p>
                        <div className="flex gap-3 w-full">
                          <button
                            onClick={() => onAcceptMatch?.(activeConversation.matchId ?? activeConversation.id)}
                            className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-accent-green text-white font-bold active:scale-95 transition-transform card-shadow"
                          >
                            <Check size={18} />
                            {t('chats.matcher')}
                          </button>
                          <button
                            onClick={() => onDeclineMatch?.(activeConversation.matchId ?? activeConversation.id)}
                            className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                          >
                            <X size={18} />
                            {t('chats.decline')}
                          </button>
                        </div>
                      </>
                    ) : activeConversation.responderResponseStatus === 'declined' ? (
                      <p className="text-center text-sm text-surface-400 leading-relaxed">
                        {t('chats.refusedAlertByName', { name: activeConversation.playerName })}
                      </p>
                    ) : (
                      <p className="text-center text-sm text-surface-400 leading-relaxed">
                        {t('chats.alertSent', { name: activeConversation.playerName })}
                      </p>
                    )
                  ) : activeConversation.flashResponseStatus === 'accepted' ? (
                    <p className="text-center text-sm text-surface-400 leading-relaxed">
                      {t('chats.alertAcceptedWaiting', { name: activeConversation.playerName })}
                    </p>
                  ) : activeConversation.flashResponseStatus === 'declined' ? (
                    <p className="text-center text-sm text-surface-400 leading-relaxed">
                      {t('chats.alertRefusedByYou')}
                    </p>
                  ) : (
                    <>
                      <p className="text-center text-sm text-surface-400 leading-relaxed mb-4">
                        {t('chats.invitedToGame', { name: activeConversation.playerName })}
                      </p>
                      <div className="flex gap-3 w-full">
                        <button
                          onClick={() => onAcceptMatch?.(activeConversation.matchId ?? activeConversation.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-accent-green text-white font-bold active:scale-95 transition-transform card-shadow"
                        >
                          <Check size={18} />
                          {t('chats.accept')}
                        </button>
                        <button
                          onClick={() => onDeclineMatch?.(activeConversation.matchId ?? activeConversation.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                        >
                          <X size={18} />
                          {t('chats.decline')}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-full bg-accent-cyan/10 flex items-center justify-center mb-3">
                    <Bell className="text-accent-cyan" size={28} />
                  </div>
                  {isInitiator ? (
                    <p className="text-center text-sm text-surface-400 leading-relaxed">
                      {t('chats.demandSent', { name: activeConversation.playerName })}
                    </p>
                  ) : (
                    <>
                      <p className="text-center text-sm text-surface-400 leading-relaxed mb-4">
                        {t('chats.wantsToPlayYou', { name: activeConversation.playerName })}
                      </p>
                      <div className="flex gap-3 w-full max-w-xs">
                        <button
                          onClick={() => onAcceptMatch?.(activeConversation.matchId ?? activeConversation.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-accent-green text-white font-bold active:scale-95 transition-transform card-shadow"
                        >
                          <Check size={18} />
                          {t('chats.accept')}
                        </button>
                        <button
                          onClick={() => onDeclineMatch?.(activeConversation.matchId ?? activeConversation.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                        >
                          <X size={18} />
                          {t('chats.decline')}
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {matchDeclined && (
            <div className="flex flex-col items-center justify-center py-8 px-4">
              <div className="w-16 h-16 rounded-full bg-accent-coral/10 flex items-center justify-center mb-3">
                <X className="text-accent-coral" size={28} />
              </div>
              <p className="text-center text-sm text-surface-400 leading-relaxed">
                {t('chats.gameRequestDeclined')}
              </p>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Full-screen profile overlay — tap avatar to see large photo, tags, location */}
        {showProfileOverlay && !isGroup && !isBroadcast && (
          <div
            className="fixed inset-0 z-50 animate-fade-in bg-[#f0f4f8] flex flex-col px-4 pt-4 pb-4"
            onClick={() => setShowProfileOverlay(false)}
          >
            {/* Close button */}
            <button
              className="absolute top-12 right-5 z-10 w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
              onClick={() => setShowProfileOverlay(false)}
            >
              <X className="text-white" size={22} />
            </button>

            {/* Photo card with margin and rounded corners */}
            <div className="flex-1 relative rounded-3xl overflow-hidden card-shadow-lg" onClick={(e) => e.stopPropagation()}>
              {activeConversation.playerPhoto ? (
                <img src={activeConversation.playerPhoto} alt="" className="absolute inset-0 w-full h-full object-cover" />
              ) : (
                <div className="absolute inset-0 bg-surface-900 flex items-center justify-center">
                  <Users className="text-surface-400" size={48} />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/40" />

              {/* Bottom overlay: name, location, bio, badges */}
              <div className="absolute bottom-0 left-0 right-0 p-5">
                <h2 className="font-display text-3xl font-bold text-white leading-tight">
                  {activeConversation.playerName}{activeConversation.playerAge ? `, ${activeConversation.playerAge}` : ''}
                </h2>
                {activeConversation.playerNeighborhood && (
                  <div className="flex items-center gap-1.5 text-white/80 text-base mt-1.5">
                    <LocationIcon size={14} />
                    {activeConversation.playerNeighborhood}
                  </div>
                )}
                {activeConversation.playerBio && (
                  <p className="text-white/90 text-sm leading-relaxed mt-3 line-clamp-3">{activeConversation.playerBio}</p>
                )}
                <div className="flex flex-wrap gap-2 mt-4">
                  {activeConversation.playerSkill && <SkillBadge skill={activeConversation.playerSkill} />}
                  {activeConversation.playerEquipment && <EquipmentBadge equipment={activeConversation.playerEquipment} />}
                  {activeConversation.playerStyle && <StyleBadge style={activeConversation.playerStyle} />}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Delete broadcast confirmation modal (shown inside conversation view) */}
        {confirmDeleteBroadcastId && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-5"
            onClick={() => setConfirmDeleteBroadcastId(null)}
          >
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
            <div
              className="relative w-full max-w-xs bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-full bg-accent-coral/10 flex items-center justify-center mb-4">
                  <Trash2 className="text-accent-coral" size={26} />
                </div>
                <h3 className="font-display text-lg font-bold text-surface-900 mb-2">
                  {isAdmin ? t('chats.deleteBroadcastMessage') : t('chats.hideBroadcastMessage')}
                </h3>
                <p className="text-sm text-surface-400 leading-relaxed mb-5">
                  {isAdmin ? t('chats.deleteBroadcastMessageDesc') : t('chats.hideBroadcastMessageDesc')}
                </p>
                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setConfirmDeleteBroadcastId(null)}
                    className="flex-1 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={() => {
                      onDeleteBroadcastMessage?.(confirmDeleteBroadcastId);
                      setConfirmDeleteBroadcastId(null);
                    }}
                    className="flex-1 py-3 rounded-2xl bg-accent-coral text-white font-bold active:scale-95 transition-transform card-shadow"
                  >
                    {t('common.delete')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Report message modal */}
        {reportMsg && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-5"
            onClick={() => { setReportMsg(null); setReportDone(false); }}
          >
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
            <div
              className="relative w-full max-w-xs bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              {reportDone ? (
                <div className="flex flex-col items-center py-4">
                  <div className="w-12 h-12 rounded-2xl bg-accent-green/10 flex items-center justify-center mb-3">
                    <Flag className="text-accent-green" size={24} />
                  </div>
                  <p className="font-display text-lg font-bold text-surface-900">{t('moderation.reportMessageDone')}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center">
                  <div className="w-12 h-12 rounded-2xl bg-accent-coral/10 flex items-center justify-center mb-3">
                    <Flag className="text-accent-coral" size={22} />
                  </div>
                  <h3 className="font-display text-lg font-bold text-surface-900 mb-2">{t('moderation.reportMessage')}</h3>
                  <p className="text-sm text-surface-400 leading-relaxed mb-4 line-clamp-2">"{reportMsg.text}"</p>
                  <div className="flex gap-3 w-full">
                    <button
                      onClick={() => setReportMsg(null)}
                      className="flex-1 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      onClick={handleReportMessage}
                      disabled={reporting}
                      className="flex-1 py-3 rounded-2xl bg-accent-coral text-white font-bold active:scale-95 transition-transform card-shadow disabled:opacity-50"
                    >
                      {reporting ? <Loader2 size={18} className="animate-spin mx-auto" /> : t('moderation.reportMessage')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Input — broadcast: admin can send, others read-only */}
        {isBroadcast && !isAdmin ? (
          <div className="px-4 pb-6 pt-3 border-t border-surface-300 glass">
            <div className="flex items-center justify-center py-2">
              <p className="text-sm text-surface-400 flex items-center gap-1.5">
                <Megaphone size={14} className="text-brand-600" />
                {t('chats.broadcastReadOnly')}
              </p>
            </div>
          </div>
        ) : canChat ? (
          <div className="px-4 pb-6 pt-3 border-t border-surface-300 glass">
            <div className="flex items-center gap-2">
              <input
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setMessageError(null); }}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder={t('chats.typeMessage')}
                className="flex-1 px-4 py-3 rounded-2xl bg-white border border-surface-300 text-surface-900 placeholder-surface-400 focus:border-brand-600 focus:outline-none transition-colors text-sm"
              />
              <button
                onClick={handleSend}
                disabled={!draft.trim() || sending}
                className="w-12 h-12 rounded-2xl bg-brand-600 flex items-center justify-center active:scale-90 transition-transform shrink-0 disabled:opacity-30 card-shadow"
              >
                {sending ? <Loader2 className="text-white animate-spin" size={20} /> : <Send className="text-white" size={20} />}
              </button>
            </div>

            {messageError && (
              <div className="mt-2 flex items-start gap-2 px-4 py-2 rounded-xl bg-accent-coral/10 border border-accent-coral/20">
                <AlertCircle className="text-accent-coral shrink-0 mt-0.5" size={14} />
                <p className="text-xs text-accent-coral leading-relaxed">{messageError}</p>
              </div>
            )}

            {/* Quick suggestions */}
            <div className="flex gap-2 mt-2 overflow-x-auto no-scrollbar">
              {[t('chats.quickSuggestion1'), t('chats.quickSuggestion2'), t('chats.quickSuggestion3')].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => setDraft(suggestion)}
                  className="shrink-0 px-3 py-1.5 rounded-full bg-white border border-surface-300 text-xs text-surface-400 active:scale-95 transition-transform"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="px-4 pb-6 pt-3 border-t border-surface-300 glass">
            <div className="flex items-center justify-center py-2">
              <p className="text-sm text-surface-400">
                {matchPending
                  ? (isInitiator
                      ? (activeConversation.responderResponseStatus === 'accepted'
                        ? t('chats.matchPendingInitiatorAccepted', { name: activeConversation.playerName })
                        : activeConversation.responderResponseStatus === 'declined'
                          ? t('chats.matchPendingInitiatorDeclined')
                          : t('chats.matchPendingInitiatorWaiting'))
                      : activeConversation.flashResponseStatus === 'accepted'
                        ? t('chats.matchPendingResponderAccepted')
                        : activeConversation.flashResponseStatus === 'declined'
                          ? t('chats.matchPendingResponderDeclined')
                          : t('chats.matchPendingResponderWaiting'))
                  : t('chats.conversationUnavailable')}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Inbox list
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-5 pt-12 pb-2">
        <h1 className="font-display text-2xl font-bold text-surface-900">{t('chats.messages')}</h1>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-3 pb-4 min-h-0">
        {(() => {
          const broadcastConvs = conversations.filter((c) => c.isBroadcast);
          const otherConvs = conversations.filter((c) => !c.isBroadcast);

          const renderConvItem = (conv: Conversation) => {
            const lastMsg = conv.messages[conv.messages.length - 1];
            const isGroup = conv.isGroup;
            return (
              <div
                key={conv.id}
                className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-surface-100 active:bg-surface-100 transition-colors text-left"
              >
                <button
                  onClick={() => setActiveId(conv.id)}
                  className="flex-1 flex items-center gap-3 min-w-0"
                >
                  <div className="relative shrink-0">
                    {conv.isBroadcast ? (
                      <div className="w-14 h-14 rounded-full bg-brand-600 flex items-center justify-center">
                        <Megaphone className="text-white" size={24} />
                      </div>
                    ) : isGroup && conv.participants ? (
                      <div className="relative w-14 h-14">
                        {conv.participants.slice(0, 2).map((p, i) => (
                          <img
                            key={p.id}
                            src={p.photo}
                            alt=""
                            loading="lazy"
                            className={`absolute rounded-full object-cover border-2 border-white ${
                              i === 0 ? 'w-9 h-9 top-0 left-0 z-10' : 'w-9 h-9 bottom-0 right-0 z-0'
                            }`}
                          />
                        ))}
                        {conv.participants.length > 2 && (
                          <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-brand-600 border-2 border-white flex items-center justify-center z-20">
                            <span className="text-[8px] font-bold text-white leading-none">+{conv.participants.length - 2}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <img src={conv.playerPhoto} alt="" loading="lazy" className="w-14 h-14 rounded-full object-cover" />
                    )}
                    {!isGroup && null}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {conv.isBroadcast ? (
                        <Megaphone size={14} className="text-brand-600 shrink-0" />
                      ) : isGroup ? (
                        <Users size={14} className="text-brand-600 shrink-0" />
                      ) : null}
                        <p className="font-bold text-surface-900 truncate">{conv.playerName}</p>
                      </div>
                      <span className="text-xs text-surface-400 shrink-0 ml-2">{conv.lastActivity}</span>
                    </div>
                    <p className="text-sm text-surface-400 truncate mt-0.5">
                      {lastMsg
                        ? `${lastMsg.senderId === 'me' ? t('chats.youPrefix') : ''}${lastMsg.text}`
                        : conv.flashMessage
                          ? conv.isInitiator
                            ? conv.responderResponseStatus === 'accepted'
                              ? t('chats.acceptedAlert')
                              : conv.responderResponseStatus === 'declined'
                                ? t('chats.refusedAlert')
                                : conv.flashMessage
                            : conv.flashResponseStatus === 'accepted'
                              ? t('chats.waitingSelection')
                              : conv.flashResponseStatus === 'declined'
                                ? t('chats.flashRefused')
                                : conv.flashMessage
                          : conv.flashAlertId
                            ? conv.isInitiator
                              ? conv.responderResponseStatus === 'accepted'
                                ? t('chats.acceptedAlert')
                                : conv.responderResponseStatus === 'declined'
                                  ? t('chats.refusedAlert')
                                  : t('chats.waitingAnswer')
                              : conv.flashResponseStatus === 'accepted'
                                ? t('chats.waitingSelection')
                                : conv.flashResponseStatus === 'declined'
                                  ? t('chats.flashRefused')
                                  : `${t('chats.createGameLabel')}${conv.flashVenue ? ' · ' + conv.flashVenue : ''}`
                            : (conv.matchStatus === 'pending' ? t('chats.pendingMatch') : t('chats.newConversation'))}
                    </p>
                  </div>
                </button>
                {onDeleteConversation && !conv.isGroup && !conv.isBroadcast && (
                  <button
                    onClick={() => setConfirmDeleteId(conv.matchId && conv.matchId.length > 0 ? conv.matchId : conv.id)}
                    className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-surface-300 active:scale-90 transition-transform"
                  >
                    <Trash2 size={18} />
                  </button>
                )}
                {onLeaveGroupConversation && conv.isGroup && (
                  <button
                    onClick={() => setConfirmLeaveId(conv.id)}
                    className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-surface-300 active:scale-90 transition-transform"
                  >
                    <LogOut size={18} />
                  </button>
                )}
              </div>
            );
          };

          if (conversations.length === 0) {
            return (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 rounded-full bg-white border border-surface-300 flex items-center justify-center mb-4 card-shadow">
                  <Send className="text-surface-400" size={28} />
                </div>
                <p className="text-surface-900 font-semibold">{t('chats.noMessages')}</p>
                <p className="text-sm text-surface-400 mt-1">{t('chats.noMessagesDesc')}</p>
              </div>
            );
          }

          return (
            <>
              {/* Messages section title */}
              <div className="flex items-center gap-2 px-2 mb-2 mt-2">
                <h2 className="font-display text-lg font-bold text-surface-900">{t('chats.messagesTitle')}</h2>
                <span className="text-surface-400 text-sm font-medium">
                  {otherConvs.length > 0 ? (otherConvs.length > 1 ? t('chats.conversations', { count: otherConvs.length }) : t('chats.conversationsOne', { count: otherConvs.length })) : ''}
                </span>
              </div>

              {/* Admin broadcast announcements — pinned to top of messages */}
              {broadcastConvs.length > 0 && (
                <div className="mb-2 space-y-1">
                  {broadcastConvs.map(renderConvItem)}
                </div>
              )}

              {/* Other conversations */}
              {otherConvs.map(renderConvItem)}
            </>
          );
        })()}
      </div>

      {/* Delete confirmation modal */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-5"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-xs bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-accent-coral/10 flex items-center justify-center mb-4">
                <Trash2 className="text-accent-coral" size={26} />
              </div>
              <h3 className="font-display text-lg font-bold text-surface-900 mb-2">{t('chats.deleteConversation')}</h3>
              <p className="text-sm text-surface-400 leading-relaxed mb-5">
                {t('chats.deleteConversationDesc')}
              </p>
              <div className="flex gap-3 w-full">
                <button
                  onClick={() => setConfirmDeleteId(null)}
                  className="flex-1 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={() => {
                    onDeleteConversation?.(confirmDeleteId);
                    setConfirmDeleteId(null);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-accent-coral text-white font-bold active:scale-95 transition-transform card-shadow"
                >
                  {t('common.delete')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Leave group confirmation modal */}
      {confirmLeaveId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-5"
          onClick={() => setConfirmLeaveId(null)}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-xs bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-brand-50 flex items-center justify-center mb-4">
                <LogOut className="text-brand-600" size={26} />
              </div>
              <h3 className="font-display text-lg font-bold text-surface-900 mb-2">{t('chats.leaveGroup')}</h3>
              <p className="text-sm text-surface-400 leading-relaxed mb-5">
                {t('chats.leaveGroupDesc')}
              </p>
              <div className="flex gap-3 w-full">
                <button
                  onClick={() => setConfirmLeaveId(null)}
                  className="flex-1 py-3 rounded-2xl bg-surface-100 text-surface-400 font-bold active:scale-95 transition-transform border border-surface-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={() => {
                    onLeaveGroupConversation?.(confirmLeaveId);
                    setConfirmLeaveId(null);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-brand-600 text-white font-bold active:scale-95 transition-transform card-shadow"
                >
                  {t('chats.leave')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
