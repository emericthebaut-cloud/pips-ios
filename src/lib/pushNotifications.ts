import { supabase } from '@/lib/supabase';

const pushDisabledKey = (userId: string) => `pips_push_disabled_${userId}`;

export function isPushDisabledLocally(userId: string): boolean {
  try {
    return localStorage.getItem(pushDisabledKey(userId)) === 'true';
  } catch {
    return false;
  }
}

export function setPushDisabledLocally(userId: string, disabled: boolean): void {
  try {
    if (disabled) {
      localStorage.setItem(pushDisabledKey(userId), 'true');
    } else {
      localStorage.removeItem(pushDisabledKey(userId));
    }
  } catch {
    // ignore storage errors
  }
}

function getCapacitorRuntime() {
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }).Capacitor;

  const isNative = typeof window !== 'undefined' && Boolean(cap?.isNativePlatform?.());
  const platform = cap?.getPlatform?.() ?? 'web';
  return { cap, isNative, platform };
}

function resolveIsSandbox(): boolean {
  if (import.meta.env.VITE_APNS_SANDBOX === 'true') return true;
  if (import.meta.env.VITE_APNS_SANDBOX === 'false') return false;
  return Boolean(import.meta.env.DEV);
}

export interface PushNotificationTapPayload {
  type: string;
  flashAlertId?: string;
  conversationId?: string;
}

export async function registerPushNotifications(
  userId: string,
  onNotificationTap?: (payload: PushNotificationTapPayload) => void,
  options?: { forceEnable?: boolean },
): Promise<{ success: boolean; reason?: 'web' | 'denied' | 'disabled' | 'error' }> {
  if (!supabase) {
    console.warn('[Push] supabase client is null');
    return { success: false, reason: 'error' };
  }

  if (options?.forceEnable) {
    setPushDisabledLocally(userId, false);
  } else if (isPushDisabledLocally(userId)) {
    console.log('[Push] Skipped automatic registration (disabled by user)');
    return { success: false, reason: 'disabled' };
  }

  const { isNative: hasNativeBridge } = getCapacitorRuntime();

  try {
    const mod = await import(/* @vite-ignore */ '@capacitor/push-notifications');
    const { PushNotifications } = mod;

    let permStatus = await PushNotifications.checkPermissions();
    console.log('[Push] checkPermissions:', permStatus.receive);

    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
      console.log('[Push] requestPermissions:', permStatus.receive);
    }

    if (permStatus.receive !== 'granted') {
      return { success: false, reason: 'denied' };
    }

    await PushNotifications.removeAllListeners();

    let registered = false;
    const registrationPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (!registered) {
          console.warn('[Push] registration timeout');
          reject(new Error('registration timeout'));
        }
      }, 10000);

      PushNotifications.addListener('registration', async (token: { value: string }) => {
        registered = true;
        clearTimeout(timeout);
        if (isPushDisabledLocally(userId)) {
          resolve();
          return;
        }
        console.log('[Push] APNs token received:', token.value);
        try {
          const isSandbox = resolveIsSandbox();
          const { error } = await supabase!
            .from('device_tokens')
            .upsert(
              { user_id: userId, token: token.value, platform: 'ios', is_sandbox: isSandbox },
              { onConflict: 'token' },
            );

          if (error) {
            console.error('[Push] device_tokens upsert error:', error);
          } else {
            // Supprime les anciens tokens obsolètes du même utilisateur sur iOS
            const { error: cleanupError } = await supabase!
              .from('device_tokens')
              .delete()
              .eq('user_id', userId)
              .eq('platform', 'ios')
              .neq('token', token.value);

            if (cleanupError) {
              console.warn('[Push] stale token cleanup warning:', cleanupError);
            }
          }
        } catch (err) {
          console.error('[Push] device_tokens exception:', err);
        }
        resolve();
      });

      PushNotifications.addListener('registrationError', (err: unknown) => {
        clearTimeout(timeout);
        console.error('[Push] registrationError:', err);
        reject(new Error('registration error'));
      });
    });

    await PushNotifications.register();
    console.log('[Push] PushNotifications.register() called');
    await registrationPromise;

    PushNotifications.addListener('pushNotificationActionPerformed', (notification: { notification: { data?: Record<string, unknown> } }) => {
      const data = notification?.notification?.data ?? {};
      const type = typeof data.type === 'string' ? data.type : 'message';
      const rawAlertId = data.flash_alert_id ?? data.flashAlertId ?? data.alert_id ?? data.alertId;
      const rawConvId = data.conversation_id ?? data.conversationId;
      const flashAlertId = typeof rawAlertId === 'string' && rawAlertId.length > 0 ? rawAlertId : undefined;
      const conversationId = typeof rawConvId === 'string' && rawConvId.length > 0 ? rawConvId : undefined;
      if (onNotificationTap) {
        onNotificationTap({ type, flashAlertId, conversationId });
      }
    });

    return { success: true };
  } catch (err) {
    console.error('[Push] registerPushNotifications caught error:', err);
    if (!hasNativeBridge) return { success: false, reason: 'web' };
    return { success: false, reason: 'error' };
  }
}

export async function unregisterPushNotifications(userId: string): Promise<void> {
  setPushDisabledLocally(userId, true);
  if (!supabase) return;
  try {
    await supabase.from('device_tokens').delete().eq('user_id', userId);
  } catch (err) {
    console.error('[Push] unregister error:', err);
  }
}

export async function resetBadgeCount(userId: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('profiles').update({ unread_badge_count: 0 }).eq('id', userId);
    const { isNative, platform } = getCapacitorRuntime();
    if (isNative && platform === 'ios') {
      const { data: rows } = await supabase
        .from('device_tokens')
        .select('token')
        .eq('user_id', userId)
        .eq('platform', 'ios');
      if (rows) {
        for (const r of rows) {
          const cleanToken = String(r.token).replace(/[^A-Fa-f0-9]/g, '');
          if (cleanToken) {
            await supabase.rpc('reset_device_badge', { p_token: cleanToken });
          }
        }
      }
      const mod = await import(/* @vite-ignore */ '@capacitor/push-notifications');
      await mod.PushNotifications.removeAllDeliveredNotifications();
    }
  } catch (err) {
    console.error('[Push] resetBadgeCount error:', err);
  }
}
