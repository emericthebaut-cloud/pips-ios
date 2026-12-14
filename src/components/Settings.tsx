import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Globe, Heart, Radio, BellRing, MessageCircle, Info, Shield, FileText, LogOut, Trash2, AlertTriangle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { registerPushNotifications, isPushDisabledLocally } from '@/lib/pushNotifications';
import { setUserLanguage } from '@/lib/i18n';

interface SettingsProps {
  sessionUserId: string;
  onBack: () => void;
  onOpenPrivacyPolicy: () => void;
  onOpenTerms: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
}

type PrefKey = 'notify_likes' | 'notify_flash_alerts' | 'notify_flash_responses' | 'notify_messages';

interface NotifPrefs {
  notify_likes: boolean;
  notify_flash_alerts: boolean;
  notify_flash_responses: boolean;
  notify_messages: boolean;
}

const DEFAULT_PREFS: NotifPrefs = {
  notify_likes: true,
  notify_flash_alerts: true,
  notify_flash_responses: true,
  notify_messages: true,
};

export function Settings({ sessionUserId, onBack, onOpenPrivacyPolicy, onOpenTerms, onSignOut, onDeleteAccount }: SettingsProps) {
  const { t, i18n } = useTranslation();
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [savingKey, setSavingKey] = useState<PrefKey | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('profiles')
      .select('notify_likes, notify_flash_alerts, notify_flash_responses, notify_messages')
      .eq('id', sessionUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) return;
        const row = data as Partial<NotifPrefs>;
        setPrefs({
          notify_likes: row.notify_likes ?? true,
          notify_flash_alerts: row.notify_flash_alerts ?? true,
          notify_flash_responses: row.notify_flash_responses ?? true,
          notify_messages: row.notify_messages ?? true,
        });
      });
  }, [sessionUserId]);

  const handleTogglePref = useCallback(async (key: PrefKey) => {
    if (!supabase) return;
    const nextValue = !prefs[key];
    setSavingKey(key);
    setNotifError(null);

    const prevPrefs = prefs;
    setPrefs((current) => ({ ...current, [key]: nextValue }));

    const { error } = await supabase
      .from('profiles')
      .update({ [key]: nextValue })
      .eq('id', sessionUserId);

    if (error) {
      setPrefs(prevPrefs);
      setNotifError(t('settings.pushError'));
      setSavingKey(null);
      return;
    }

    if (nextValue && isPushDisabledLocally(sessionUserId)) {
      const result = await registerPushNotifications(sessionUserId, undefined, { forceEnable: true });
      if (!result.success) {
        if (result.reason === 'web') {
          setNotifError(t('settings.pushWebOnly'));
        } else if (result.reason === 'denied') {
          setNotifError(t('settings.pushDenied'));
        } else {
          setNotifError(t('settings.pushError'));
        }
      }
    }

    setSavingKey(null);
  }, [prefs, sessionUserId, t]);

  const items: {
    key: PrefKey;
    label: string;
    description: string;
    icon: typeof Heart;
  }[] = [
    {
      key: 'notify_likes',
      label: t('settings.notifyLikes'),
      description: t('settings.notifyLikesDesc'),
      icon: Heart,
    },
    {
      key: 'notify_flash_alerts',
      label: t('settings.notifyFlashAlerts'),
      description: t('settings.notifyFlashAlertsDesc'),
      icon: Radio,
    },
    {
      key: 'notify_flash_responses',
      label: t('settings.notifyFlashResponses'),
      description: t('settings.notifyFlashResponsesDesc'),
      icon: BellRing,
    },
    {
      key: 'notify_messages',
      label: t('settings.notifyMessages'),
      description: t('settings.notifyMessagesDesc'),
      icon: MessageCircle,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#dbeaf4] flex flex-col animate-slide-up">
      <div className="flex items-center gap-3 px-5 pt-12 pb-4 bg-brand-50">
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-white border border-surface-300 flex items-center justify-center active:scale-90 transition-transform card-shadow"
        >
          <ChevronLeft className="text-surface-900" size={22} />
        </button>
        <h1 className="font-display text-xl font-bold text-surface-900">{t('settings.title')}</h1>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 pt-4 pb-8 space-y-4">
        <div className="rounded-2xl bg-white border border-surface-300 overflow-hidden card-shadow divide-y divide-surface-200">
          <div className="px-4 pt-4 pb-2">
            <p className="text-sm font-semibold text-surface-400">{t('settings.notifications')}</p>
            {notifError && (
              <p className="text-sm text-accent-coral mt-1">{notifError}</p>
            )}
          </div>
          {items.map(({ key, label, description, icon: Icon }) => {
            const enabled = prefs[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleTogglePref(key)}
                disabled={savingKey === key}
                className="w-full flex items-center gap-3 p-4 active:bg-surface-100 transition-colors disabled:opacity-50"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${enabled ? 'bg-brand-600' : 'bg-surface-200'}`}>
                  <Icon className={enabled ? 'text-white' : 'text-surface-400'} size={20} />
                </div>
                <div className="flex-1 text-left">
                  <p className="font-semibold text-surface-900">{label}</p>
                  <p className="text-sm text-surface-400">{description}</p>
                </div>
                <div className={`w-12 h-7 rounded-full transition-colors shrink-0 ${enabled ? 'bg-brand-600' : 'bg-surface-300'} relative`}>
                  <div className={`absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all ${enabled ? 'left-[26px]' : 'left-0.5'}`} />
                </div>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl bg-white border border-surface-300 p-4 card-shadow">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center shrink-0">
              <Globe className="text-surface-500" size={20} />
            </div>
            <div className="flex-1 text-left">
              <p className="font-semibold text-surface-900">{t('settings.language')}</p>
              <p className="text-sm text-surface-400">{t('settings.languageDesc')}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([
              { code: 'fr', label: t('settings.french'), flag: '🇫🇷', alt: 'France' },
              { code: 'en', label: t('settings.english'), flag: '🇬🇧', alt: 'United Kingdom' },
            ] as const).map((item) => {
              const active = (i18n.resolvedLanguage || i18n.language || 'fr').startsWith(item.code);
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setUserLanguage(sessionUserId, item.code)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                    active
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-surface-50 text-surface-900 border-surface-300 hover:bg-surface-100'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-lg leading-none" role="img" aria-label={item.alt}>
                    {item.flag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-surface-300 p-4 card-shadow flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center shrink-0">
            <Info className="text-surface-400" size={20} />
          </div>
          <div>
            <p className="font-semibold text-surface-900">{t('settings.about')}</p>
            <p className="text-sm text-surface-400 mt-0.5">{t('common.appName')} — {t('settings.version')}</p>
          </div>
        </div>

        <button
          onClick={onOpenPrivacyPolicy}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <Shield className="text-surface-500" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('profile.privacyPolicy')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>

        <button
          onClick={onOpenTerms}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <FileText className="text-surface-500" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('terms.title')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>

        <div className="rounded-2xl bg-white border border-surface-300 overflow-hidden card-shadow">
          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-3 p-4 active:bg-surface-100 transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
              <LogOut className="text-accent-coral" size={20} />
            </div>
            <p className="flex-1 text-left font-semibold text-accent-coral">{t('profile.signOut')}</p>
          </button>
        </div>

        <button
          onClick={() => setShowDeleteConfirm(true)}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-coral/10 flex items-center justify-center">
            <Trash2 className="text-accent-coral" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-accent-coral">{t('profile.deleteAccount')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setShowDeleteConfirm(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-sm bg-white rounded-3xl p-6 card-shadow-lg animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-accent-coral/10 flex items-center justify-center">
                <AlertTriangle className="text-accent-coral" size={24} />
              </div>
              <button onClick={() => setShowDeleteConfirm(false)} className="w-9 h-9 rounded-full bg-surface-100 flex items-center justify-center">
                <X className="text-surface-400" size={20} />
              </button>
            </div>
            <h3 className="font-display text-xl font-bold text-surface-900 mb-2">{t('profile.deleteAccountTitle')}</h3>
            <p className="text-sm text-surface-400 leading-relaxed mb-6">{t('profile.deleteAccountWarning')}</p>
            <div className="space-y-2">
              <button
                onClick={() => {
                  setShowDeleteConfirm(false);
                  onDeleteAccount();
                }}
                className="w-full py-3.5 rounded-2xl bg-accent-coral text-white font-bold active:scale-95 transition-transform"
              >
                {t('profile.deleteAccountConfirm')}
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="w-full py-3.5 rounded-2xl bg-surface-200 border border-surface-300 text-surface-900 font-bold active:scale-95 transition-transform"
              >
                {t('profile.deleteAccountCancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
