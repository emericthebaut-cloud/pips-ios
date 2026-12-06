import type { SkillLevel, EquipmentStatus, StylePreference } from '@/types';
import { PepperIcon } from '@/components/PepperIcon';
import { CoffeeIcon } from '@/components/CoffeeIcon';
import { LuggageIcon } from '@/components/LuggageIcon';
import { useTranslation } from 'react-i18next';

const skillIcons: Record<SkillLevel, string> = {
  Beginner: '⭐',
  Intermediate: '⭐⭐',
  Advanced: '⭐⭐⭐',
  Expert: '👑',
};

export function SkillBadge({ skill }: { skill: SkillLevel | null }) {
  const { t } = useTranslation();
  if (!skill) return null;

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-white text-black border-brand-200">
      <span className="text-xs leading-none" aria-hidden="true">{skillIcons[skill]}</span>
      {t(`skill.${skill}`)}
    </span>
  );
}

export function StyleBadge({ style }: { style: StylePreference }) {
  const { t } = useTranslation();

  if (style === 'both') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-white text-black border-brand-200">
          <PepperIcon size={12} />
          {t('style.competitive')}
        </span>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-white text-black border-brand-200">
          <CoffeeIcon size={12} />
          {t('style.casual')}
        </span>
      </span>
    );
  }

  const isCompetitive = style === 'competitive';
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-white text-black border-brand-200">
      {isCompetitive ? <PepperIcon size={12} /> : <CoffeeIcon size={12} />}
      {t(`style.${style}`)}
    </span>
  );
}

export function EquipmentBadge({ equipment }: { equipment: EquipmentStatus }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-white text-black border-brand-200">
      <LuggageIcon size={12} />
      {t(`equipment.${equipment}`)}
    </span>
  );
}
