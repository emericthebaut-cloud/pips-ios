import { useState, useRef, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import type { UserProfile, SkillLevel, EquipmentStatus, StylePreference, Gender } from '@/types';
import { ChevronRight, Camera, Check, ArrowRight, Loader2, LocateFixed, MapPin, Radar, UserRound, UserRoundCog, AlertCircle } from 'lucide-react';
import { LocationMap } from '@/components/LocationMap';
import { PepperIcon } from '@/components/PepperIcon';
import { CoffeeIcon } from '@/components/CoffeeIcon';
import { LuggageIcon } from '@/components/LuggageIcon';
import { compressFile } from '@/lib/compressPhoto';
import { moderateImage } from '@/lib/moderateImage';
import { moderateText } from '@/lib/moderateText';
import { useTranslation } from 'react-i18next';

interface OnboardingProps {
  onComplete: (profile: UserProfile) => void;
  existingProfile?: UserProfile | null;
}

export function Onboarding({ onComplete, existingProfile }: OnboardingProps) {
  const { t, i18n } = useTranslation();
  const isEditMode = !!existingProfile;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(existingProfile?.name ?? '');
  const [hasProviderName, setHasProviderName] = useState(false);

  useEffect(() => {
    if (isEditMode || !supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      const meta = data?.user?.user_metadata;
      const rawProviderName = (
        meta?.given_name ||
        meta?.full_name ||
        meta?.name ||
        ''
      ).trim();
      const providerName = rawProviderName.split(/\s+/)[0] || '';
      if (providerName && !name) {
        setName(providerName);
        setHasProviderName(true);
      }
    });
  }, [isEditMode]);
  const [age, setAge] = useState(existingProfile?.age ?? '');
  const [photo, setPhoto] = useState(existingProfile?.photo ?? '');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [latitude, setLatitude] = useState<number | null>(existingProfile?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(existingProfile?.longitude ?? null);
  const [locationManual, setLocationManual] = useState<boolean>(existingProfile?.locationManual ?? false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [matchRadiusKm, setMatchRadiusKm] = useState(existingProfile?.defaultMatchRadiusKm ?? 10);
  const [photoChecking, setPhotoChecking] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [validatingName, setValidatingName] = useState(false);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressFile(file);
    if (!compressed) return;
    setPhotoChecking(true);
    setPhotoError(null);
    const result = await moderateImage(compressed);
    setPhotoChecking(false);
    if (result.approved) {
      setPhoto(compressed);
    } else {
      setPhotoError(t('onboarding.photoRejected'));
    }
  };
  const [skill, setSkill] = useState<SkillLevel | null>(existingProfile?.skill ?? null);
  const [equipment, setEquipment] = useState<EquipmentStatus | null>(existingProfile?.equipment ?? null);
  const [style, setStyle] = useState<StylePreference | null>(existingProfile?.style ?? null);
  const [gender, setGender] = useState<Gender | null>(existingProfile?.gender ?? null);

  const steps = t('onboarding.steps', { returnObjects: true }) as string[];

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationError(t('onboarding.locationUnavailable'));
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude);
        setLongitude(pos.coords.longitude);
        setLocationManual(false);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(t('onboarding.locationDenied'));
        } else {
          setLocationError(t('onboarding.locationError'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const canProceed = () => {
    if (isEditMode) return true;
    if (step === 1) return name.trim().length > 0 && age.trim().length > 0;
    if (step === 2) return true;
    if (step === 3) return photo.length > 0;
    if (step === 4) return true;
    if (step === 5) return equipment !== null;
    if (step === 6) return style !== null;
    return true;
  };

  const handleFinish = async () => {
    setNameError(null);
    const trimmedName = name.trim().length > 0 ? name.trim() : (existingProfile?.name ?? '');
    if (trimmedName) {
      setValidatingName(true);
      const result = await moderateText(trimmedName);
      setValidatingName(false);
      if (!result.approved) {
        setNameError(t('moderation.textRejected'));
        setStep(1);
        return;
      }
    }
    onComplete(
      {
        name: trimmedName,
        age: age.trim().length > 0 ? age.trim() : (existingProfile?.age ?? ''),
        neighborhood: existingProfile?.neighborhood ?? '',
        skill: skill,
        equipment: equipment ?? (existingProfile?.equipment ?? 'has_board'),
        style: style ?? (existingProfile?.style ?? 'casual'),
        photo: photo.length > 0 ? photo : (existingProfile?.photo ?? ''),
        isVip: existingProfile?.isVip ?? false,
        latitude,
        longitude,
        locationManual,
        defaultMatchRadiusKm: matchRadiusKm,
        gender,
      },
    );
  };

  const skillLevels: { level: SkillLevel; icon: string; border: string; bg: string; text: string; chip: string }[] = [
    { level: 'Beginner', icon: '⭐', border: 'border-brand-400', bg: 'bg-brand-50', text: 'text-brand-600', chip: 'bg-brand-400' },
    { level: 'Intermediate', icon: '⭐⭐', border: 'border-brand-600', bg: 'bg-brand-50', text: 'text-brand-600', chip: 'bg-brand-600' },
    { level: 'Advanced', icon: '⭐⭐⭐', border: 'border-accent-yellow', bg: 'bg-accent-yellow/10', text: 'text-accent-yellow', chip: 'bg-accent-yellow' },
    { level: 'Expert', icon: '👑', border: 'border-brand-700', bg: 'bg-brand-50', text: 'text-brand-700', chip: 'bg-brand-700' },
  ];

  return (
    <div className="min-h-screen bg-white flex flex-col relative overflow-hidden">
      <div className="flex gap-1.5 px-6 pt-12 pb-4 relative z-10">
        {steps.map((_, i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
              i <= step ? 'bg-white' : 'bg-white/30'
            }`}
          />
        ))}
      </div>

      <div className="flex-1 flex flex-col px-6 pb-8">
        {step === 0 && (
          <>
            <div
              className="fixed inset-0 bg-cover bg-center bg-no-repeat z-0 pointer-events-none"
              style={{ backgroundImage: "url(/plateau_backgammon.jpg)" }}
            />
            <div className="flex-1 flex flex-col items-center justify-center text-center animate-slide-up relative z-10">
              <button
                onClick={() => setStep(1)}
                className="w-full max-w-xs py-4 rounded-2xl font-bold text-lg active:scale-95 transition-transform flex items-center justify-center gap-2 card-shadow bg-white text-[#2c4a63]"
                style={{ transform: "translateY(290px)" }}
              >
                {isEditMode ? t('onboarding.edit') : t('onboarding.start')}
                <ArrowRight size={20} />
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <div className="flex-1 flex flex-col justify-center animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.aboutYou')}</h2>
            <p className="text-[#1e3a5f]/80 mb-8">{t('onboarding.aboutYouDesc')}</p>
            <div className="rounded-2xl bg-white border border-surface-300 p-3.5 card-shadow mb-6">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#1e3a5f]/70">
                  {t('settings.language')}
                </span>
                <span className="text-xs text-[#1e3a5f]/60">
                  {t('settings.languageDesc')}
                </span>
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
                      onClick={() => {
                        i18n.changeLanguage(item.code);
                        try { localStorage.setItem('pips_lang', item.code); } catch {}
                      }}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-sm font-semibold transition-all ${
                        active
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'bg-surface-50 text-[#1e3a5f] border-surface-300 hover:bg-surface-100'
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

            {(!hasProviderName || isEditMode || nameError) && (
              <>
                <label className="text-sm text-[#1e3a5f]/80 mb-2 font-medium">{t('onboarding.name')}</label>
                <input
                  value={name}
                  onChange={(e) => { setName(e.target.value); setNameError(null); }}
                  placeholder={t('onboarding.namePlaceholder')}
                  className="w-full px-4 py-3.5 rounded-2xl bg-white border border-surface-300 text-surface-900 placeholder-surface-400 focus:border-brand-600 focus:outline-none transition-colors mb-2 card-shadow"
                />
              </>
            )}
            {nameError && (
              <div className="mb-3 px-4 py-3 rounded-2xl bg-accent-coral/20 border border-accent-coral/40 flex items-start gap-2">
                <AlertCircle className="text-white shrink-0 mt-0.5" size={18} />
                <p className="text-sm text-[#1e3a5f] leading-relaxed">{nameError}</p>
              </div>
            )}

            <label className="text-sm text-[#1e3a5f]/80 mb-2 font-medium">{t('onboarding.age')}</label>
            <input
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder={t('onboarding.agePlaceholder')}
              inputMode="numeric"
              type="number"
              className="w-full px-4 py-3.5 rounded-2xl bg-white border border-surface-300 text-surface-900 placeholder-surface-400 focus:border-brand-600 focus:outline-none transition-colors mb-5 card-shadow"
            />

            <label className="text-sm text-[#1e3a5f]/80 mb-2 font-medium">
              {t('onboarding.gender')} <span className="text-[#1e3a5f]/50 font-normal">({(i18n.resolvedLanguage || i18n.language || 'fr').startsWith('fr') ? 'optionnel' : 'optional'})</span>
            </label>
            <div className="flex gap-3 mb-6">
              <button
                type="button"
                onClick={() => setGender(gender === 'male' ? null : 'male')}
                className={`flex-1 py-3.5 rounded-2xl border-2 font-bold transition-all active:scale-98 card-shadow flex items-center justify-center gap-2 ${
                  gender === 'male'
                    ? 'border-brand-600 bg-brand-50 text-brand-600'
                    : 'border-surface-300 bg-white text-surface-400'
                }`}
              >
                <UserRound size={20} />
                {t('onboarding.male')}
              </button>
              <button
                type="button" onClick={() => setGender(gender === 'female' ? null : 'female')}
                className={`flex-1 py-3.5 rounded-2xl border-2 font-bold transition-all active:scale-98 card-shadow flex items-center justify-center gap-2 ${
                  gender === 'female'
                    ? 'border-accent-coral bg-accent-coral/10 text-accent-coral'
                    : 'border-surface-300 bg-white text-surface-400'
                }`}
              >
                <UserRoundCog size={20} />
                {t('onboarding.female')}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="flex-1 flex flex-col justify-center animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.locationTitle')}</h2>
            <p className="text-[#1e3a5f]/80 mb-8">{t('onboarding.locationDesc')}</p>

            <label className="text-sm text-[#1e3a5f]/80 mb-2 font-medium">{t('onboarding.yourLocation')}</label>
            {latitude !== null && longitude !== null ? (
              <div className="rounded-2xl bg-white border border-surface-300 overflow-hidden card-shadow">
                <LocationMap
                  latitude={latitude}
                  longitude={longitude}
                  onChange={(lat, lng) => {
                    setLatitude(lat);
                    setLongitude(lng);
                    setLocationManual(true);
                  }}
                />
                <div className="px-4 py-3 flex items-center gap-2">
                  <MapPin className="text-brand-600 shrink-0" size={18} />
                  <p className="text-sm text-surface-500 flex-1">
                    {latitude.toFixed(4)}, {longitude.toFixed(4)}
                  </p>
                  <button
                    onClick={requestLocation}
                    disabled={locating}
                    className="text-sm text-brand-600 font-semibold active:scale-95 transition-transform flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {locating ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />}
                    {t('onboarding.recenter')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={requestLocation}
                disabled={locating}
                className="w-full px-5 py-4 rounded-2xl bg-white border border-surface-300 text-surface-900 font-bold active:scale-95 transition-transform flex items-center gap-4 card-shadow disabled:opacity-50"
              >
                {locating ? (
                  <>
                    <Loader2 size={26} className="text-brand-600 animate-spin shrink-0" />
                    <span className="text-sm">{t('onboarding.locating')}</span>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-full bg-brand-50 flex items-center justify-center shrink-0">
                      <LocateFixed className="text-brand-600" size={24} />
                    </div>
                    <div className="flex-1 text-left">
                      <p>{t('onboarding.locate')}</p>
                      <p className="text-sm text-surface-400 font-normal mt-0.5">{t('onboarding.locateDesc')}</p>
                    </div>
                  </>
                )}
              </button>
            )}

            {locationError && (
              <p className="text-sm text-[#1e3a5f]/70 text-center px-4 mt-3">{locationError}</p>
            )}

            <div className="mt-6 px-4 py-4 rounded-2xl bg-white border border-surface-300 card-shadow">
              <div className="flex items-center justify-between mb-3">
                <label className="text-sm text-surface-500 font-medium flex items-center gap-1.5">
                  <Radar size={14} className="text-brand-600" />
                  {t('onboarding.matchRadius')}
                </label>
                <span className="text-lg font-bold text-brand-600 tabular-nums">{matchRadiusKm} km</span>
              </div>
              <input
                type="range"
                min={1}
                max={30}
                value={matchRadiusKm}
                onChange={(e) => setMatchRadiusKm(Number(e.target.value))}
                className="flash-slider"
              />
              <div className="flex items-center justify-between mt-1 text-[10px] text-surface-400 font-medium">
                <span>1 km</span>
                <span>30 km</span>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex-1 flex flex-col animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.photoTitle')}</h2>
            <p className="text-[#1e3a5f]/80 mb-6">{t('onboarding.photoDesc')}</p>

            <div className="mb-6 flex justify-center">
              <div className="relative">
                {photoChecking ? (
                  <div className="w-40 h-40 rounded-3xl bg-white border-2 border-brand-600 flex flex-col items-center justify-center card-shadow-lg">
                    <Loader2 className="text-brand-600 animate-spin mb-2" size={28} />
                    <span className="text-xs text-surface-400 font-medium px-3 text-center">{t('onboarding.photoChecking')}</span>
                  </div>
                ) : photo ? (
                  <img src={photo} alt={t('onboarding.photoSelected')} className="w-40 h-40 rounded-3xl object-cover border-2 border-brand-600 card-shadow-lg" />
                ) : (
                  <div className="w-40 h-40 rounded-3xl bg-white border-2 border-dashed border-surface-300 flex items-center justify-center card-shadow-lg">
                    <Camera className="text-surface-400" size={40} />
                  </div>
                )}
                {!photoChecking && (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-brand-600 flex items-center justify-center active:scale-90 transition-transform card-shadow"
                  >
                    <Camera className="text-white" size={20} />
                  </button>
                )}
              </div>
            </div>

            {photoError && (
              <div className="mb-4 px-4 py-3 rounded-2xl bg-accent-coral/10 border border-accent-coral/30 flex items-start gap-2">
                <AlertCircle className="text-accent-coral shrink-0 mt-0.5" size={18} />
                <p className="text-sm text-accent-coral leading-relaxed">{photoError}</p>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-3.5 rounded-2xl bg-white border border-surface-300 text-surface-900 font-semibold active:scale-95 transition-transform flex items-center justify-center gap-2 card-shadow mb-4"
            >
              <Camera className="text-brand-600" size={20} />
              {t('onboarding.chooseFromAlbum')}
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="flex-1 flex flex-col justify-center animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.skillTitle')}</h2>
            <p className="text-[#1e3a5f]/80 mb-8">{t('onboarding.skillDesc')}</p>

            <div className="space-y-3">
              {skillLevels.map(({ level: s, icon, border, bg, text, chip }) => {
                const isSelected = skill === s;
                return (
                  <button
                    key={s}
                    onClick={() => setSkill(isSelected ? null : s)}
                    className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                      isSelected ? `${border} ${bg}` : 'border-surface-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-start gap-3">
                        <span className="text-xl leading-none mt-1" aria-hidden="true">{icon}</span>
                        <div>
                          <p className={`font-bold text-lg ${isSelected ? text : 'text-surface-900'}`}>{t(`skill.${s}`)}</p>
                          <p className="text-sm text-surface-400 mt-0.5">{t(`skill.${s}Desc`)}</p>
                        </div>
                      </div>
                      {isSelected && (
                        <div className={`w-7 h-7 rounded-full ${chip} flex items-center justify-center`}>
                          <Check className="text-white" size={18} strokeWidth={3} />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}

              <button
                onClick={() => setSkill(null)}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  skill === null ? 'border-brand-600 bg-white' : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-start gap-3">
                    <span className="text-xl leading-none mt-1" aria-hidden="true">—</span>
                    <div>
                      <p className={`font-bold text-lg ${skill === null ? 'text-brand-600' : 'text-surface-900'}`}>{t('onboarding.skillNone')}</p>
                      <p className="text-sm text-surface-400 mt-0.5">{t('onboarding.skillNoneDesc')}</p>
                    </div>
                  </div>
                  {skill === null && (
                    <div className="w-7 h-7 rounded-full bg-brand-600 flex items-center justify-center">
                      <Check className="text-white" size={18} strokeWidth={3} />
                    </div>
                  )}
                </div>
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="flex-1 flex flex-col justify-center animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.equipmentTitle')}</h2>
            <p className="text-[#1e3a5f]/80 mb-8">{t('onboarding.equipmentDesc')}</p>

            <div className="space-y-3">
              <button
                onClick={() => setEquipment('has_board')}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  equipment === 'has_board'
                    ? 'border-brand-600 bg-brand-50'
                    : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${equipment === 'has_board' ? 'bg-brand-600' : 'bg-surface-200'}`}>
                    <LuggageIcon size={24} className={equipment === 'has_board' ? 'text-white' : 'text-surface-400'} />
                  </div>
                  <div className="flex-1">
                    <p className={`font-bold text-lg ${equipment === 'has_board' ? 'text-brand-600' : 'text-surface-900'}`}>{t('equipment.has_board')}</p>
                    <p className="text-sm text-surface-400">{t('equipment.has_board_desc')}</p>
                  </div>
                  {equipment === 'has_board' && <Check className="text-brand-600" size={22} strokeWidth={3} />}
                </div>
              </button>

              <button
                onClick={() => setEquipment('needs_board')}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  equipment === 'needs_board'
                    ? 'border-brand-400 bg-brand-50'
                    : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <p className={`font-bold text-lg ${equipment === 'needs_board' ? 'text-brand-400' : 'text-surface-900'}`}>{t('equipment.needs_board')}</p>
                    <p className="text-sm text-surface-400">{t('equipment.needs_board_desc')}</p>
                  </div>
                  {equipment === 'needs_board' && <Check className="text-brand-400" size={22} strokeWidth={3} />}
                </div>
              </button>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="flex-1 flex flex-col justify-center animate-slide-up">
            <h2 className="font-display text-3xl font-bold text-[#1e3a5f] mb-2">{t('onboarding.styleTitle')}</h2>
            <p className="text-[#1e3a5f]/80 mb-8">{t('onboarding.styleDesc')}</p>

            <div className="space-y-3">
              <button
                onClick={() => setStyle('competitive')}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  style === 'competitive'
                    ? 'border-accent-pepper bg-accent-pepper/10'
                    : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${style === 'competitive' ? 'bg-accent-pepper' : 'bg-surface-200'}`}>
                    <PepperIcon size={24} className={style === 'competitive' ? 'text-white' : 'text-surface-400'} />
                  </div>
                  <div className="flex-1">
                    <p className={`font-bold text-lg ${style === 'competitive' ? 'text-accent-pepper' : 'text-surface-900'}`}>{t('style.competitive')}</p>
                    <p className="text-sm text-surface-400">{t('style.competitiveDesc')}</p>
                  </div>
                  {style === 'competitive' && <Check className="text-accent-pepper" size={22} strokeWidth={3} />}
                </div>
              </button>

              <button
                onClick={() => setStyle('casual')}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  style === 'casual'
                    ? 'border-accent-cyan bg-accent-cyan/10'
                    : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${style === 'casual' ? 'bg-accent-cyan' : 'bg-surface-200'}`}>
                    <CoffeeIcon size={24} className={style === 'casual' ? 'text-white' : 'text-surface-400'} />
                  </div>
                  <div className="flex-1">
                    <p className={`font-bold text-lg ${style === 'casual' ? 'text-accent-cyan' : 'text-surface-900'}`}>{t('style.casual')}</p>
                    <p className="text-sm text-surface-400">{t('style.casualDesc')}</p>
                  </div>
                  {style === 'casual' && <Check className="text-accent-cyan" size={22} strokeWidth={3} />}
                </div>
              </button>

              <button
                onClick={() => setStyle('both')}
                className={`w-full p-5 rounded-2xl border-2 text-left transition-all active:scale-98 card-shadow ${
                  style === 'both'
                    ? 'border-brand-600 bg-brand-50'
                    : 'border-surface-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <p className={`font-bold text-lg ${style === 'both' ? 'text-brand-600' : 'text-surface-900'}`}>{t('style.both')}</p>
                    <p className="text-sm text-surface-400">{t('style.bothDesc')}</p>
                  </div>
                  {style === 'both' && <Check className="text-brand-600" size={22} strokeWidth={3} />}
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      {step > 0 && (
        <div className="px-6 pb-10 flex items-center gap-3">
          {step > 1 && (
            <button
              onClick={() => setStep(step - 1)}
              className="px-6 py-4 rounded-2xl bg-white border border-surface-300 text-surface-900 font-semibold active:scale-95 transition-transform card-shadow"
            >
              {t('common.back')}
            </button>
          )}
          <button
            disabled={!canProceed() || validatingName}
            onClick={() => (step < 6 ? setStep(step + 1) : handleFinish())}
            className="flex-1 py-4 rounded-2xl bg-[#EA9401] text-white font-bold text-lg active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-30 disabled:active:scale-100 card-shadow"
          >
            {validatingName ? (
              <>
                <Loader2 size={20} className="animate-spin" />
                {t('moderation.checking')}
              </>
            ) : step < 6 ? (
              <>
                {t('common.continue')}
                <ChevronRight size={20} />
              </>
            ) : (
              <>
                {t('common.save')}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
