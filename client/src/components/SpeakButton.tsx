import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Button, type ButtonProps } from './ui';
import { useSettings } from '../contexts/SettingsContext';
import { spokenLang } from '../lib/utils';

export function SpeakButton({
  text,
  label,
  variant = 'ghost',
  size = 'sm',
  className,
}: {
  text: string;
  label?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
}) {
  const { language, t } = useSettings();
  const [speaking, setSpeaking] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggle = () => {
    if (!supported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = spokenLang(language);
    utterance.rate = 0.94;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={toggle}
      disabled={!supported}
      title={supported ? undefined : t('a11y.notSupported')}
      aria-pressed={speaking}
      className={className}
    >
      {speaking ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
      {label ?? (speaking ? t('a11y.stopSpeaking') : t('a11y.speak'))}
    </Button>
  );
}
