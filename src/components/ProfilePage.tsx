import { useRef, useState } from 'react';
import type { UserProfile } from '@/types';
import { SkillBadge, EquipmentBadge, StyleBadge } from './Badges';
import { ChevronRight, Edit3, Camera, Shield, Contact, Lock, Settings2, SlidersHorizontal, Loader2, AlertCircle } from 'lucide-react';
import { compressFile } from '@/lib/compressPhoto';
import { moderateImage } from '@/lib/moderateImage';
import { useTranslation } from 'react-i18next';

interface ProfilePageProps {
  profile: UserProfile;
  onEditProfile: () => void;
  onPhotoChange: (photo: string) => void;
  onOpenContacts: () => void;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenSettings: () => void;
  onOpenFilters: () => void;
  activeFilterCount: number;
}

export function ProfilePage({ profile, onEditProfile, onPhotoChange, onOpenContacts, isAdmin, onOpenAdmin, onOpenSettings, onOpenFilters, activeFilterCount }: ProfilePageProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoChecking, setPhotoChecking] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressFile(file);
    if (!compressed) return;
    setPhotoChecking(true);
    setPhotoError(null);
    const result = await moderateImage(compressed);
    setPhotoChecking(false);
    if (result.approved) {
      onPhotoChange(compressed);
    } else {
      setPhotoError(t('profile.photoRejected'));
    }
  };
  return (
    <div className="flex-1 flex flex-col overflow-y-auto no-scrollbar">
      <div className="relative pt-12 pb-6 px-5 bg-brand-50">
        <div className="mb-5">
          <h1 className="font-display text-2xl font-bold text-surface-900">{t('profile.title')}</h1>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative">
            {photoChecking ? (
              <div className="w-24 h-24 rounded-3xl bg-surface-100 border-2 border-brand-600 flex flex-col items-center justify-center card-shadow-lg">
                <Loader2 className="text-brand-600 animate-spin" size={20} />
              </div>
            ) : (
              <img src={profile.photo} alt={profile.name} className="w-24 h-24 rounded-3xl object-cover border-2 border-brand-600 card-shadow-lg" />
            )}
            {!photoChecking && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-2 -right-2 w-9 h-9 rounded-full bg-brand-600 flex items-center justify-center active:scale-90 transition-transform card-shadow"
              >
                <Camera className="text-white" size={18} />
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-bold text-surface-900">{profile.name}</h2>
            <p className="text-surface-400 text-sm">{t('profile.ageNeighborhood', { age: profile.age, neighborhood: profile.neighborhood })}</p>
          </div>
        </div>
        {photoError && (
          <div className="mt-3 px-4 py-3 rounded-2xl bg-accent-coral/10 border border-accent-coral/30 flex items-start gap-2">
            <AlertCircle className="text-accent-coral shrink-0 mt-0.5" size={18} />
            <p className="text-sm text-accent-coral leading-relaxed">{photoError}</p>
          </div>
        )}
      </div>

      <div className="px-5 space-y-4 pb-4 pt-4">
        <div className="rounded-2xl bg-white border border-surface-300 p-4 card-shadow">
          <p className="text-sm font-semibold text-surface-400 mb-3">{t('profile.yourTags')}</p>
          <div className="flex flex-wrap gap-2">
            <SkillBadge skill={profile.skill} />
            <EquipmentBadge equipment={profile.equipment} />
            <StyleBadge style={profile.style} />
          </div>
        </div>

        <button
          onClick={onOpenContacts}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <Contact className="text-brand-600" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('profile.contacts')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>

        {isAdmin && (
          <button
            onClick={onOpenAdmin}
            className="w-full flex items-center gap-3 p-4 rounded-2xl bg-brand-50 border border-brand-200 active:scale-98 transition-transform card-shadow"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center">
              <Lock className="text-white" size={20} />
            </div>
            <p className="flex-1 text-left font-semibold text-brand-700">{t('admin.title')}</p>
            <ChevronRight className="text-brand-400" size={20} />
          </button>
        )}

        <button
          onClick={onOpenFilters}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <SlidersHorizontal className="text-brand-600" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('filters.title')}</p>
          {activeFilterCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-xs font-bold">{activeFilterCount}</span>
          ) : (
            <ChevronRight className="text-surface-400" size={20} />
          )}
        </button>

        <button
          onClick={onEditProfile}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <Edit3 className="text-accent-cyan" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('profile.editProfile')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>

        <button
          onClick={onOpenSettings}
          className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-surface-300 active:scale-98 transition-transform card-shadow"
        >
          <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center">
            <Settings2 className="text-surface-500" size={20} />
          </div>
          <p className="flex-1 text-left font-semibold text-surface-900">{t('settings.title')}</p>
          <ChevronRight className="text-surface-400" size={20} />
        </button>
      </div>
    </div>
  );
}
