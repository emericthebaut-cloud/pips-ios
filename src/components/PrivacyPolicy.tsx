import { Shield, ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PrivacyPolicyProps {
  onBack: () => void;
}

export function PrivacyPolicy({ onBack }: PrivacyPolicyProps) {
  const { t } = useTranslation();
  const sections = t('privacy.sections', { returnObjects: true }) as { title: string; body: string }[];

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col">
      <div className="shrink-0 bg-brand-600 px-4 pt-12 pb-4 flex items-center gap-3">
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center active:scale-90 transition-transform"
        >
          <ChevronLeft className="text-white" size={24} />
        </button>
        <div className="flex items-center gap-2">
          <Shield className="text-white" size={22} />
          <h1 className="font-display text-xl font-bold text-white">{t('privacy.title')}</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        <div className="rounded-2xl bg-surface-100 p-4">
          <p className="text-sm text-surface-500 leading-relaxed">{t('privacy.intro')}</p>
        </div>

        {sections.map((section, i) => (
          <div key={i} className="space-y-2">
            <h2 className="font-display text-lg font-bold text-surface-900">{section.title}</h2>
            <p className="text-sm text-surface-500 leading-relaxed whitespace-pre-line">{section.body}</p>
          </div>
        ))}

        <div className="rounded-2xl bg-accent-coral/10 border border-accent-coral/20 p-4">
          <h2 className="font-display text-lg font-bold text-accent-coral mb-2">{t('privacy.contactTitle')}</h2>
          <p className="text-sm text-surface-500 leading-relaxed">{t('privacy.contactBody')}</p>
        </div>
      </div>
    </div>
  );
}
