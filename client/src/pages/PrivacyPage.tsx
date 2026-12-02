import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Baby,
  BellRing,
  BrainCircuit,
  Database,
  FileImage,
  HeartHandshake,
  Mail,
  ShieldAlert,
  ShieldCheck,
  UserRoundCheck,
  type LucideIcon,
} from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';
import type { TranslationKey } from '../i18n';
import { Badge, Card, InfoNote, PageHeader } from '../components/ui';

interface PolicySection {
  icon: LucideIcon;
  title: TranslationKey;
  body: TranslationKey;
}

const SECTIONS: PolicySection[] = [
  { icon: Database, title: 'privacy.dataTitle', body: 'privacy.dataText' },
  { icon: BrainCircuit, title: 'privacy.aiTitle', body: 'privacy.aiText' },
  { icon: ShieldCheck, title: 'privacy.storageTitle', body: 'privacy.storageText' },
  { icon: FileImage, title: 'privacy.imagesTitle', body: 'privacy.imagesText' },
  { icon: BellRing, title: 'privacy.notificationsTitle', body: 'privacy.notificationsText' },
  { icon: UserRoundCheck, title: 'privacy.rightsTitle', body: 'privacy.rightsText' },
  { icon: Baby, title: 'privacy.childrenTitle', body: 'privacy.childrenText' },
  { icon: Mail, title: 'privacy.contactTitle', body: 'privacy.contactText' },
];

export function PrivacyPage() {
  const { t } = useSettings();

  return (
    <div className="hero-wash">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-ink-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('privacy.back')}
        </Link>

        <div className="rounded-3xl border border-brand-100 bg-white p-6 shadow-soft sm:p-10">
          <PageHeader
            eyebrow={t('privacy.eyebrow')}
            title={t('privacy.title')}
            text={t('privacy.intro')}
            actions={<Badge tone="brand">{t('privacy.updated')}</Badge>}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: ShieldCheck, label: t('landing.privacyPoint1') },
              { icon: HeartHandshake, label: t('landing.privacyPoint2') },
              { icon: UserRoundCheck, label: t('landing.privacyPoint3') },
            ].map((point) => {
              const Icon = point.icon;
              return (
                <div
                  key={point.label}
                  className="flex items-start gap-2.5 rounded-2xl border border-ink-100 bg-ink-50/60 p-4"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 shadow-sm">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-xs font-medium leading-relaxed text-ink-700">{point.label}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {SECTIONS.map((section, index) => {
            const Icon = section.icon;
            return (
              <Card key={section.title} className="p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                      {String(index + 1).padStart(2, '0')}
                    </p>
                    <h2 className="mt-0.5 text-base font-bold text-ink-950">{t(section.title)}</h2>
                    <p className="mt-2 text-sm leading-relaxed text-ink-600">{t(section.body)}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        <InfoNote tone="warning" title={t('privacy.disclaimerTitle')} className="mt-6">
          <span className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('privacy.disclaimerText')}</span>
          </span>
        </InfoNote>

        <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-ink-100 bg-white p-5 sm:flex-row sm:items-center">
          <p className="text-xs leading-relaxed text-ink-500">{t('privacy.openSource')}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            {t('privacy.back')}
          </Link>
        </div>
      </div>
    </div>
  );
}
