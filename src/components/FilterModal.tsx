import { SlidersHorizontal, X, Check, Radar } from 'lucide-react';
import type { SkillLevel, Gender, StylePreference } from '@/types';
import { useTranslation } from 'react-i18next';

export interface ProfileFilters {
  gender: 'all' | Gender;
  skills: SkillLevel[];
  styles: StylePreference[];
  ageMin: number;
  ageMax: number;
  maxDistanceKm: number;
}

interface FilterModalProps {
  filters: ProfileFilters;
  onChange: (filters: ProfileFilters) => void;
  onClose: () => void;
}

const ALL_SKILLS: SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const MIN_DIST = 1;
const MAX_DIST = 100;
const UNLIMITED_DIST = MAX_DIST;

const MIN_AGE = 18;
const MAX_AGE = 99;

export function FilterModal({ filters, onChange, onClose }: FilterModalProps) {
  const { t } = useTranslation();

  const toggleSkill = (skill: SkillLevel) => {
    const next = filters.skills.includes(skill)
      ? filters.skills.filter((s) => s !== skill)
      : [...filters.skills, skill];
    onChange({ ...filters, skills: next });
  };

  const toggleStyle = (style: StylePreference) => {
    const next = filters.styles.includes(style)
      ? filters.styles.filter((s) => s !== style)
      : [...filters.styles, style];
    onChange({ ...filters, styles: next });
  };

  const genderOptions: Array<{ value: 'all' | Gender; label: string }> = [
    { value: 'all', label: t('filters.allGenders') },
    { value: 'male', label: t('onboarding.male') },
    { value: 'female', label: t('onboarding.female') },
  ];

  const hasAgeFilter = filters.ageMin !== MIN_AGE || filters.ageMax !== MAX_AGE;
  const hasDistanceFilter = filters.maxDistanceKm !== UNLIMITED_DIST;

  const activeCount =
    (filters.gender !== 'all' ? 1 : 0) +
    (filters.skills.length > 0 ? 1 : 0) +
    (filters.styles.length > 0 ? 1 : 0) +
    (hasAgeFilter ? 1 : 0) +
    (hasDistanceFilter ? 1 : 0);

  const reset = () => onChange({
    gender: 'all',
    skills: [],
    styles: [],
    ageMin: MIN_AGE,
    ageMax: MAX_AGE,
    maxDistanceKm: UNLIMITED_DIST,
  });

  const allStyles: StylePreference[] = ['competitive', 'casual'];

  const ageRange = MAX_AGE - MIN_AGE;
  const fillLeft = ((filters.ageMin - MIN_AGE) / ageRange) * 100;
  const fillRight = ((filters.ageMax - MIN_AGE) / ageRange) * 100;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-md bg-white rounded-t-3xl p-6 card-shadow-lg animate-slide-up max-h-[85vh] overflow-y-auto no-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center">
              <SlidersHorizontal className="text-brand-600" size={20} />
            </div>
            <h3 className="font-display text-xl font-bold text-black">{t('filters.title')}</h3>
            {activeCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-xs font-bold">{activeCount}</span>
            )}
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center active:scale-90 transition-transform">
            <X className="text-neutral-700" size={20} />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <p className="text-sm font-semibold text-neutral-700 mb-2">{t('filters.gender')}</p>
            <div className="flex gap-2">
              {genderOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => onChange({ ...filters, gender: opt.value })}
                  className={`flex-1 py-2.5 rounded-xl font-semibold text-sm transition-all active:scale-95 ${
                    filters.gender === opt.value
                      ? 'bg-brand-600 text-white'
                      : 'bg-neutral-100 text-black'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-neutral-700">{t('filters.ageRange')}</p>
              <span className="text-sm font-bold text-brand-600 tabular-nums">
                {filters.ageMin} – {filters.ageMax === MAX_AGE ? `${MAX_AGE}+` : filters.ageMax}
              </span>
            </div>
            <div className="dual-range">
              <div className="dual-range-track" />
              <div
                className="dual-range-fill"
                style={{ left: `${fillLeft}%`, width: `${fillRight - fillLeft}%` }}
              />
              <input
                type="range"
                min={MIN_AGE}
                max={MAX_AGE}
                value={filters.ageMin}
                onChange={(e) => onChange({ ...filters, ageMin: Math.min(Number(e.target.value), filters.ageMax) })}
              />
              <input
                type="range"
                min={MIN_AGE}
                max={MAX_AGE}
                value={filters.ageMax}
                onChange={(e) => onChange({ ...filters, ageMax: Math.max(Number(e.target.value), filters.ageMin) })}
              />
            </div>
            <div className="flex items-center justify-between mt-1 text-[10px] text-neutral-700 font-medium">
              <span>{MIN_AGE}</span>
              <span>{MAX_AGE}+</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-neutral-700 flex items-center gap-1.5">
                <Radar size={14} className="text-brand-600" />
                {t('filters.maxDistance')}
              </p>
              <span className="text-sm font-bold text-brand-600 tabular-nums">{filters.maxDistanceKm >= UNLIMITED_DIST ? t('filters.unlimited') : `${filters.maxDistanceKm} km`}</span>
            </div>
            <input
              type="range"
              min={MIN_DIST}
              max={MAX_DIST}
              value={filters.maxDistanceKm}
              onChange={(e) => onChange({ ...filters, maxDistanceKm: Number(e.target.value) })}
              className="single-range"
            />
            <div className="flex items-center justify-between mt-1 text-[10px] text-neutral-700 font-medium">
              <span>{MIN_DIST} km</span>
              <span>{t('filters.unlimited')}</span>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-neutral-700 mb-2">{t('filters.skillLevel')}</p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_SKILLS.map((skill) => {
                const selected = filters.skills.includes(skill);
                return (
                  <button
                    key={skill}
                    onClick={() => toggleSkill(skill)}
                    className={`flex items-center gap-2 p-3 rounded-xl font-semibold text-sm transition-all active:scale-95 ${
                      selected ? 'bg-brand-600 text-white' : 'bg-neutral-100 text-black'
                    }`}
                  >
                    {selected ? <Check size={16} className="shrink-0" /> : <div className="w-4 h-4 rounded-full border-2 border-neutral-400 shrink-0" />}
                    {t(`skill.${skill}`)}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-neutral-700 mt-1.5">{t('filters.skillHint')}</p>
          </div>

          <div>
            <p className="text-sm font-semibold text-neutral-700 mb-2">{t('filters.stylePreference')}</p>
            <div className="flex gap-2">
              {allStyles.map((style) => {
                const selected = filters.styles.includes(style);
                return (
                  <button
                    key={style}
                    onClick={() => toggleStyle(style)}
                    className={`flex-1 py-2.5 rounded-xl font-semibold text-sm transition-all active:scale-95 ${
                      selected ? 'bg-brand-600 text-white' : 'bg-neutral-100 text-black'
                    }`}
                  >
                    {t(`style.${style}`)}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-neutral-700 mt-1.5">{t('filters.styleHint')}</p>
          </div>
        </div>

        <div className="flex gap-2 mt-6">
          {activeCount > 0 && (
            <button
              onClick={reset}
              className="flex-1 py-3.5 rounded-2xl bg-neutral-100 text-black font-semibold active:scale-95 transition-transform"
            >
              {t('filters.reset')}
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 py-3.5 rounded-2xl bg-brand-600 text-white font-bold active:scale-95 transition-transform"
          >
            {t('filters.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}
