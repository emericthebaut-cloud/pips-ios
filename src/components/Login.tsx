import { useState, useEffect } from 'react';
import { SignInWithApple, type SignInWithAppleResponse, type SignInWithAppleOptions } from '@capacitor-community/apple-sign-in';
import { Dices, Mail, Lock, ArrowRight, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';

function GoogleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" fill="#34A853"/>
      <path d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z" fill="#EA4335"/>
    </svg>
  );
}

function AppleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className="shrink-0"
      aria-hidden="true"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.87-1.01 2.98 1.07.08 2.16-.54 2.83-1.35" />
    </svg>
  );
}
import { supabase } from '@/lib/supabase';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

function getRedirectUrl(): string {
  if (Capacitor.isNativePlatform()) {
    return 'com.pips.backgammon://login-callback';
  }
  return window.location.origin;
}

interface LoginProps {
  onAuthSuccess: () => void;
  onOpenTerms: () => void;
  onOpenPrivacyPolicy: () => void;
}

export function Login({ onAuthSuccess, onOpenTerms, onOpenPrivacyPolicy }: LoginProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
    useEffect(() => {
        const handleVisibilityChange = () => {
          if (document.visibilityState === 'visible') {
            setTimeout(() => {
              setGoogleLoading(false);
              setAppleLoading(false);
            }, 3000);
          }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
      }, []);

  const waitForOAuthSession = (authUrl: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const popup = window.open(
        authUrl,
        'oauth-auth',
        'width=500,height=600,left=' + (window.screenX + (window.outerWidth - 500) / 2) + ',top=' + (window.screenY + (window.outerHeight - 600) / 2),
      );
      if (!popup) {
        reject(new Error('Popup bloque - autorisez les popups pour vous connecter'));
        return;
      }

      let done = false;

      const checkSession = async () => {
        if (done) return;
        const { data } = await supabase!.auth.getSession();
        if (data.session) {
          done = true;
          clearInterval(poll);
          clearTimeout(timeout);
          window.removeEventListener('storage', onStorage);
          try { popup.close(); } catch { /* ignore */ }
          resolve();
        }
      };

      // Poll: when popup closes, check session a few times (localStorage may need a moment)
      const poll = setInterval(() => {
        if (done) return;
        if (popup.closed) {
          clearInterval(poll);
          if (!done) {
            done = true;
            clearTimeout(timeout);
            window.removeEventListener('storage', onStorage);
            checkSession().then(() => {
              if (!supabase) return;
              // If session not found yet, try a few more times
              let attempts = 0;
            const retry = setInterval(async () => {
              if (attempts++ > 10) { clearInterval(retry); reject(new Error('La connexion a echoue - reessayez')); return; }
                const { data } = await supabase.auth.getSession();
                if (data.session) { clearInterval(retry); resolve(); }
              }, 300);
            });
          }
        }
      }, 500);

      // Also listen for storage events (popup writes session to shared localStorage)
      const onStorage = (e: StorageEvent) => {
        if (done) return;
        if (e.key && e.key.includes('sb-') && e.newValue) {
          checkSession();
        }
      };
      window.addEventListener('storage', onStorage);

      // Timeout: 2 minutes
      const timeout = setTimeout(() => {
        if (!done) {
          done = true;
          clearInterval(poll);
          window.removeEventListener('storage', onStorage);
          try { popup.close(); } catch { /* ignore */ }
          reject(new Error('La connexion a expire - reessayez'));
        }
      }, 120000);
    });
  };

  const openNativeOAuthSession = async (oauthUrl: string): Promise<void> => {
    const handleCallbackPayload = async (result: { url?: string; canceled?: boolean; error?: string } | null | undefined) => {
      if (result?.canceled) {
        return;
      }
      if (result?.error) {
        throw new Error(result.error);
      }
      if (supabase && result?.url) {
        const parsed = new URL(result.url);
        const authCode = parsed.searchParams.get("code");
        if (authCode) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(authCode);
          if (exErr) throw exErr;
        }
      }
      onAuthSuccess();
    };

    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let capPlugins = (window as any)?.Capacitor?.Plugins;
    let pipsOAuthPlugin = capPlugins?.PipsOAuth;
    let handlers = (window as any)?.webkit?.messageHandlers;
    let handler = handlers?.pipsOAuth;

    for (let i = 0; i < 20; i++) {
      if (
        (pipsOAuthPlugin && typeof pipsOAuthPlugin.startAuth === "function") ||
        (handler && typeof handler.postMessage === "function")
      ) {
        break;
      }
      await wait(100);
      capPlugins = (window as any)?.Capacitor?.Plugins;
      pipsOAuthPlugin = capPlugins?.PipsOAuth;
      handlers = (window as any)?.webkit?.messageHandlers;
      handler = handlers?.pipsOAuth;
    }

    if (pipsOAuthPlugin && typeof pipsOAuthPlugin.startAuth === "function") {
      const result = await pipsOAuthPlugin.startAuth({
        url: oauthUrl,
        callbackScheme: "com.pips.backgammon",
      });
      await handleCallbackPayload(result);
      return;
    }

    return new Promise((resolve, reject) => {
      if (!handler || typeof handler.postMessage !== "function") {
        reject(new Error("Impossible d'initialiser la connexion sécurisée. Fermez et relancez l'application puis réessayez."));
        return;
      }

      (window as any).__pipsOAuthCallback = async (result: { url?: string; canceled?: boolean; error?: string }) => {
        delete (window as any).__pipsOAuthCallback;
        try {
          await handleCallbackPayload(result);
          resolve();
        } catch (err) {
          reject(err);
        }
      };

      handler.postMessage({
        url: oauthUrl,
        callbackScheme: "com.pips.backgammon",
      });
    });
  };

  const isMobileBrowser = !Capacitor.isNativePlatform() &&
    (navigator.maxTouchPoints > 0 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));

    const handleGoogleSignIn = async () => {
        if (!supabase) {
          setError(t('login.errorDb'));
          return;
        }
        setGoogleLoading(true);
        setError(null);
        try {
          if (Capacitor.isNativePlatform()) {
            const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
              provider: 'google',
              options: {
                redirectTo: 'com.pips.backgammon://login-callback',
                skipBrowserRedirect: true,
                queryParams: {
                  prompt: 'select_account',
                },
              },
            });
            if (oauthError) throw oauthError;
            if (!data?.url) throw new Error('Aucune URL OAuth Google recue (verifier provider Google dans Supabase)');
            await openNativeOAuthSession(data.url);
            setGoogleLoading(false);
          } else if (isMobileBrowser) {
            const { error: oauthError } = await supabase.auth.signInWithOAuth({
              provider: 'google',
              options: {
                redirectTo: getRedirectUrl(),
                queryParams: {
                  prompt: 'select_account',
                },
              },
            });
            if (oauthError) throw oauthError;
          } else {
            const { data: oauthData, error: oauthError } = await supabase.auth.signInWithOAuth({
              provider: 'google',
              options: {
                redirectTo: getRedirectUrl(),
                skipBrowserRedirect: true,
                queryParams: {
                  prompt: 'select_account',
                },
              },
            });
            if (oauthError) throw oauthError;
            if (!oauthData?.url) throw new Error('Aucune URL OAuth recue');

            await waitForOAuthSession(oauthData.url);
            setGoogleLoading(false);
            onAuthSuccess();
          }
        } catch (err) {
          setGoogleLoading(false);
          const msg = err instanceof Error ? err.message : t('login.errorGeneric');
          setError(msg);
        }
      };

      const handleAppleSignIn = async () => {
        if (!supabase) {
          setError(t('login.errorDb'));
          return;
        }
        setAppleLoading(true);
        setError(null);
        try {
          if (Capacitor.getPlatform() === 'ios') {
            const options: SignInWithAppleOptions = {
              clientId: 'com.pips.backgammon',
              redirectURI: 'com.pips.backgammon://login-callback',
              scopes: 'email name',
            };
            const result = await SignInWithApple.authorize(options);
            const resp: SignInWithAppleResponse['response'] = result.response;
            if (!resp?.identityToken) {
              throw new Error('Aucun identityToken Apple reçu');
            }
            const { error: idTokenError } = await supabase.auth.signInWithIdToken({
              provider: 'apple',
              token: resp.identityToken,
            });
            if (idTokenError) throw idTokenError;

            const givenName = resp.givenName?.trim();
            const familyName = resp.familyName?.trim();
            const fullName = [givenName, familyName].filter(Boolean).join(' ');
            if (givenName || fullName) {
              await supabase.auth.updateUser({
                data: {
                  ...(givenName ? { given_name: givenName } : {}),
                  ...(familyName ? { family_name: familyName } : {}),
                  ...(fullName ? { full_name: fullName, name: fullName } : {}),
                },
              });
            }
            setAppleLoading(false);
            onAuthSuccess();
          } else {
            const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
              provider: 'apple',
              options: {
                redirectTo: Capacitor.isNativePlatform()
                  ? 'com.pips.backgammon://login-callback'
                  : getRedirectUrl(),
                skipBrowserRedirect: true,
              },
            });
            if (oauthError) throw oauthError;
            if (!data?.url) throw new Error('Aucune URL OAuth Apple recue (verifier provider Apple dans Supabase)');
            if (Capacitor.isNativePlatform()) {
              await openNativeOAuthSession(data.url);
            } else {
              await Browser.open({ url: data.url });
            }
            setAppleLoading(false);
          }
        } catch (err) {
          setAppleLoading(false);
          const msg = err instanceof Error ? err.message : t('login.errorGeneric');
          if (!msg.toLowerCase().includes('cancel') && !msg.includes('1001')) {
            setError(msg);
          }
        }
      };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    if (!supabase) {
      setError(t('login.errorDb'));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (mode === 'signup') {
        if (password.trim().length < 6) {
          throw new Error(t('login.errorPasswordLength'));
        }
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password: password.trim(),
        });
        if (signUpError) throw signUpError;
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password.trim(),
        });
        if (signInError) throw signInError;
      }
      onAuthSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('login.errorGeneric');
      if (msg.includes('Invalid login credentials')) {
        setError(t('login.errorInvalidCredentials'));
      } else if (msg.includes('already registered') || msg.includes('already been registered')) {
        setError(t('login.errorAlreadyRegistered'));
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden" style={{ backgroundColor: "#EA9401" }}>
      <img
        src="/bonhomme_detoure.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-x-0 top-1/2 -translate-y-[calc(50%+40px)] mx-auto max-w-[360px] w-[78%] h-auto object-contain z-0"
      />

      <div className="flex-1 flex flex-col justify-center px-6 relative z-10">
            <img src="/login-title-pips.png" alt="Pips" className="pointer-events-none select-none h-20 w-auto object-contain drop-shadow-[0_2px_8px_rgba(44,74,99,0.25)] mt-[72px]" />
        <div className="flex flex-col items-center text-center mb-10">
          <h1 className="flex justify-center translate-y-[15px] translate-y-[30px] translate-y-[30px]">
            
          </h1>
          
        </div>

        <div className="bg-transparent p-2 mt-auto pb-8">
          <div>
          {error && (
            <div className="mb-3 p-3 rounded-xl bg-red-950/80 border border-red-300/40 text-white text-xs text-center flex items-center justify-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <button
            onClick={handleAppleSignIn}
            disabled={appleLoading}
            className="w-full mt-4 py-3.5 rounded-2xl bg-white text-[#1e3a5f] border border-surface-300 font-semibold active:scale-95 transition-transform flex items-center justify-center gap-3 disabled:opacity-50 card-shadow"
          >
            {appleLoading ? (
              <Loader2 className="animate-spin" size={20} />
            ) : (
              <AppleIcon size={20} />
            )}
            {t('login.apple')}
          </button>

          <button
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
            className="w-full mt-3 py-3.5 rounded-2xl bg-white border border-surface-300 text-surface-900 font-semibold active:scale-95 transition-transform flex items-center justify-center gap-3 disabled:opacity-50 card-shadow"
          >
            {googleLoading ? (
              <Loader2 className="animate-spin" size={20} />
            ) : (
              <GoogleIcon size={20} />
            )}
            {t('login.google')}
          </button>


          <p className="text-center text-xs text-white/75 leading-relaxed mt-5 px-2">
            {t('login.legalPrefix')}{' '}
            <button onClick={onOpenTerms} className="text-white font-semibold underline">
              {t('login.legalTerms')}
            </button>{' '}
            {t('login.legalAnd')}{' '}
            <button onClick={onOpenPrivacyPolicy} className="text-white font-semibold underline">
              {t('login.legalPrivacy')}
            </button>
            {t('login.legalSuffix')}
          </p>
          </div>
        </div>
      </div>
    </div>
  );
}
