import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from '@/locales/fr.json';
import en from '@/locales/en.json';

const GLOBAL_STORAGE_KEY = 'pips_lang';
const USER_STORAGE_PREFIX = 'pips_lang_';

function isValidLang(value: string | null | undefined): value is 'fr' | 'en' {
  return value === 'fr' || value === 'en';
}

function getDeviceDefaultLanguage(): 'fr' | 'en' {
  const navLang = (typeof navigator !== 'undefined' ? navigator.language : 'fr').toLowerCase();
  return navLang.startsWith('fr') ? 'fr' : 'en';
}

function getStoredGlobalLanguage(): 'fr' | 'en' | null {
  try {
    const saved = window.localStorage.getItem(GLOBAL_STORAGE_KEY);
    return isValidLang(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function getStoredUserLanguage(userId: string): 'fr' | 'en' | null {
  if (!userId) return null;
  try {
    const saved = window.localStorage.getItem(`${USER_STORAGE_PREFIX}${userId}`);
    return isValidLang(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function setUserLanguage(userId: string | null | undefined, lng: 'fr' | 'en'): void {
  try {
    if (userId) {
      window.localStorage.setItem(`${USER_STORAGE_PREFIX}${userId}`, lng);
    } else {
      window.localStorage.setItem(GLOBAL_STORAGE_KEY, lng);
    }
  } catch {
    // ignore storage errors
  }
  if (i18n.language !== lng) {
    void i18n.changeLanguage(lng);
  }
}

export function applyUserLanguage(userId: string | null | undefined): void {
  const targetLang: 'fr' | 'en' = userId
    ? (getStoredUserLanguage(userId) ?? getDeviceDefaultLanguage())
    : (getStoredGlobalLanguage() ?? getDeviceDefaultLanguage());

  if (i18n.language !== targetLang) {
    void i18n.changeLanguage(targetLang);
  }
}

function detectInitialLanguage(): 'fr' | 'en' {
  return getStoredGlobalLanguage() ?? getDeviceDefaultLanguage();
}

i18n.use(initReactI18next).init({
  resources: {
    fr: { translation: fr },
    en: { translation: en },
  },
  lng: detectInitialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
