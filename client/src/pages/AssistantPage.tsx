import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CornerDownLeft,
  MessageCircle,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConfig } from '../contexts/ConfigContext';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { apiErrorMessage, apiFetch } from '../lib/api';
import { todaysUpcoming } from '../lib/reminders';
import { todayISO, uid as newId } from '../lib/utils';
import { localeFor } from '../i18n';
import type { ChatMessage, ChatResponse } from '../types';
import { SpeakButton } from '../components/SpeakButton';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  InfoNote,
  PageHeader,
  Toggle,
} from '../components/ui';

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const SUGGESTION_KEYS = [
  'assistant.suggestion1',
  'assistant.suggestion2',
  'assistant.suggestion3',
  'assistant.suggestion4',
  'assistant.suggestion5',
] as const;

const SPEAK_KEY = 'svasthya.assistant.speak';

function readSpeakPreference(): boolean {
  try {
    return localStorage.getItem(SPEAK_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AssistantPage() {
  const { t, language, reduceMotion } = useSettings();
  const { config } = useConfig();
  const { profile, data, loading, addRecord, updateRecord, removeRecord } = useData();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [contextEnabled, setContextEnabled] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(readSpeakPreference);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const sessionIdRef = useRef<string | null>(null);
  const initializedRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const latestSession = useMemo(() => {
    return [...data.chatHistory].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  }, [data.chatHistory]);

  const aiUnavailable = config ? !config.capabilities.ai : false;
  const canUseVoice = typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructor }).webkitSpeechRecognition,
    );

  useEffect(() => {
    if (initializedRef.current || loading) return;
    initializedRef.current = true;
    if (!latestSession) return;
    sessionIdRef.current = latestSession.id;
    setSessionId(latestSession.id);
    setMessages(latestSession.messages);
    setContextEnabled(latestSession.contextEnabled);
  }, [latestSession, loading]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
  }, [messages, sending, error, reduceMotion]);

  useEffect(() => {
    try {
      localStorage.setItem(SPEAK_KEY, String(autoSpeak));
    } catch {
      // Preference applies only for this session if storage is unavailable.
    }
  }, [autoSpeak]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const persist = async (nextMessages: ChatMessage[], nextContext = contextEnabled) => {
    const updatedAt = new Date().toISOString();
    if (sessionIdRef.current) {
      await updateRecord('chatHistory', sessionIdRef.current, {
        messages: nextMessages,
        updatedAt,
        contextEnabled: nextContext,
      });
      return;
    }
    const created = await addRecord('chatHistory', {
      messages: nextMessages,
      updatedAt,
      contextEnabled: nextContext,
    });
    sessionIdRef.current = created.id;
    setSessionId(created.id);
  };

  const buildContext = () => {
    if (!contextEnabled) return {};
    const latestPlan = [...data.mealPlans]
      .filter((plan) => plan.date === todayISO())
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .at(-1);
    return {
      name: profile?.name?.trim() || undefined,
      foodPreference: profile?.foodPreference,
      allergies: profile?.allergies ?? [],
      region: profile?.region?.trim() || undefined,
      wakeTime: profile?.wakeTime,
      sleepTime: profile?.sleepTime,
      recentMeals: data.mealRecords.slice(-8).map((record) => record.foodName),
      todaysPlan: latestPlan
        ? latestPlan.meals.flatMap((meal) => meal.items.map((item) => item.name)).slice(0, 10)
        : [],
      upcomingReminders: todaysUpcoming(data.reminders)
        .slice(0, 8)
        .map((occurrence) => `${occurrence.reminder.title} at ${occurrence.time}`),
      page: 'assistant',
    };
  };

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = localeFor(language);
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };

  const requestAnswer = async (content: string, baseMessages: ChatMessage[]) => {
    setSending(true);
    setError(null);
    try {
      const response = await apiFetch<ChatResponse>('/assistant/chat', {
        method: 'POST',
        body: {
          message: content,
          language,
          context: buildContext(),
        },
      });
      const assistantMessage: ChatMessage = {
        id: newId(),
        role: 'assistant',
        content: response.reply,
        createdAt: new Date().toISOString(),
        language: response.language,
      };
      const next = [...baseMessages, assistantMessage];
      setMessages(next);
      await persist(next).catch((persistError) => {
        setError(apiErrorMessage(persistError));
      });
      if (autoSpeak) speak(response.reply);
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content) {
      toast.error(t('assistant.typeMessage'));
      return;
    }
    if (sending) return;
    setInput('');
    const userMessage: ChatMessage = {
      id: newId(),
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
      language,
    };
    const next = [...messages, userMessage];
    setMessages(next);
    try {
      await persist(next);
    } catch (persistError) {
      setError(apiErrorMessage(persistError));
      return;
    }
    await requestAnswer(content, next);
  };

  const retry = async () => {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    if (!lastUser) return;
    await requestAnswer(lastUser.content, messages);
  };

  const toggleContext = async (enabled: boolean) => {
    setContextEnabled(enabled);
    if (!sessionIdRef.current) return;
    try {
      await updateRecord('chatHistory', sessionIdRef.current, {
        contextEnabled: enabled,
        updatedAt: new Date().toISOString(),
      });
    } catch (persistError) {
      toast.error(apiErrorMessage(persistError));
    }
  };

  const startListening = () => {
    setVoiceError(null);
    if (!canUseVoice) {
      setVoiceError(t('assistant.voiceUnsupported'));
      return;
    }
    const speechWindow = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      setVoiceError(t('assistant.voiceUnsupported'));
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    try {
      const recognition = new Constructor();
      recognition.lang = localeFor(language);
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        let transcript = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (!result) continue;
          transcript += result[0]?.transcript ?? '';
        }
        if (transcript.trim()) setInput(transcript.trim());
      };
      recognition.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(t('assistant.microphoneDenied'));
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setVoiceError(t('a11y.notSupported'));
        }
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError(t('assistant.voiceUnsupported'));
    }
  };

  const clear = async () => {
    if (!sessionIdRef.current) {
      setMessages([]);
      setClearOpen(false);
      return;
    }
    setClearing(true);
    try {
      await removeRecord('chatHistory', sessionIdRef.current);
      sessionIdRef.current = null;
      setSessionId(null);
      setMessages([]);
      setError(null);
      setClearOpen(false);
      toast.success(t('assistant.cleared'));
    } catch (clearError) {
      toast.error(apiErrorMessage(clearError));
    } finally {
      setClearing(false);
    }
  };

  const contextSummary = [
    profile?.foodPreference ? t(`pref.${profile.foodPreference === 'non_vegetarian' ? 'nonVegetarian' : profile.foodPreference}` as never) : null,
    profile?.region ? profile.region : null,
    data.mealRecords.length > 0 ? `${data.mealRecords.length} meals` : null,
    data.reminders.length > 0 ? `${data.reminders.length} reminders` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('assistant.eyebrow')}
        title={t('assistant.title')}
        text={t('assistant.subtitle')}
        actions={
          <Button variant="outline" size="sm" onClick={() => setClearOpen(true)} disabled={messages.length === 0}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('assistant.clear')}
          </Button>
        }
      />

      {aiUnavailable ? (
        <InfoNote tone="warning" title={t('config.aiTitle')}>
          {t('assistant.noConfig')}
        </InfoNote>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="flex min-h-[520px] flex-col overflow-hidden">
          <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-5" aria-live="polite" aria-relevant="additions">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-2 py-10 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                  <Sparkles className="h-7 w-7" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-lg font-bold text-ink-950">
                  {profile?.name?.trim() ? t('assistant.welcomeName', { name: profile.name.trim() }) : t('assistant.welcome')}
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-600">{t('assistant.disclaimer')}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTION_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void send(t(key))}
                      disabled={sending || aiUnavailable}
                      className="rounded-full border border-ink-200 bg-white px-3 py-1.5 text-xs font-medium text-ink-700 hover:border-brand-300 hover:text-brand-800 disabled:opacity-50"
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="space-y-4">
                {messages.map((message) => (
                  <li key={message.id} className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : ''}`}>
                    {message.role === 'assistant' ? (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      </span>
                    ) : null}
                    <div className={`max-w-[88%] sm:max-w-[75%] ${message.role === 'user' ? 'order-first' : ''}`}>
                      <div
                        className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          message.role === 'user'
                            ? 'rounded-br-md bg-brand-600 text-white'
                            : 'rounded-bl-md border border-ink-100 bg-ink-50 text-ink-800'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      </div>
                      {message.role === 'assistant' ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          <SpeakButton text={message.content} variant="ghost" size="sm" label={t('a11y.speak')} />
                          <span className="text-[10px] text-ink-400">{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      ) : null}
                    </div>
                    {message.role === 'user' ? (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink-100 text-ink-600">
                        <UserRound className="h-4 w-4" aria-hidden="true" />
                      </span>
                    ) : null}
                  </li>
                ))}
                {sending ? (
                  <li className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <Bot className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-ink-100 bg-ink-50 px-4 py-3" aria-label={t('assistant.thinking')}>
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-400" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-400" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-400" />
                    </span>
                  </li>
                ) : null}
              </ul>
            )}
            <div ref={endRef} />
          </div>

          {error ? (
            <div className="border-t border-red-200 bg-red-50 px-4 py-3" role="alert">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <div className="flex-1">
                  <p className="text-xs leading-relaxed text-red-900">{error}</p>
                  <Button variant="outline" size="sm" className="mt-2 border-red-200 bg-white text-red-800" onClick={() => void retry()} disabled={sending}>
                    {t('assistant.retry')}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="border-t border-ink-100 p-3 sm:p-4">
            {voiceError ? (
              <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
                {voiceError}
              </p>
            ) : null}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={startListening}
                disabled={!canUseVoice || sending}
                aria-pressed={listening}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                  listening
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50 disabled:text-ink-300'
                }`}
                title={canUseVoice ? t('assistant.voiceInput') : t('assistant.voiceUnsupported')}
                aria-label={listening ? t('assistant.listening') : t('assistant.voiceInput')}
              >
                {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              <label className="flex-1">
                <span className="sr-only">{t('assistant.placeholder')}</span>
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={t('assistant.placeholder')}
                  maxLength={2000}
                  rows={1}
                  disabled={aiUnavailable}
                  className="max-h-40 min-h-11 w-full resize-y rounded-xl border border-ink-200 bg-white px-3.5 py-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-ink-50"
                />
              </label>
              <Button
                className="h-11 shrink-0 px-3"
                onClick={() => void send()}
                loading={sending}
                disabled={!input.trim() || aiUnavailable}
                aria-label={t('assistant.send')}
              >
                {!sending ? <Send className="h-4 w-4" aria-hidden="true" /> : null}
                <span className="hidden sm:inline">{t('assistant.send')}</span>
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
              <span className="inline-flex items-center gap-1">
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                {t('assistant.listeningHint')}
              </span>
              <span>{t('assistant.promptLanguage', { language: language === 'hi' ? t('common.hindi') : language === 'kn' ? t('common.kannada') : t('common.english') })}</span>
            </div>
          </div>
        </Card>

        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-bold text-ink-950">{t('assistant.suggestionsTitle')}</h2>
            <div className="mt-3 flex flex-col gap-1.5">
              {SUGGESTION_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => void send(t(key))}
                  disabled={sending || aiUnavailable}
                  className="rounded-lg border border-ink-100 bg-white px-3 py-2 text-left text-xs font-medium text-ink-700 hover:border-brand-300 hover:text-brand-800 disabled:opacity-50"
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink-950">{t('assistant.contextLabel')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('assistant.contextText')}</p>
              </div>
              <MessageCircle className="h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
            </div>
            <div className="mt-2">
              <Toggle
                checked={contextEnabled}
                onChange={(enabled) => void toggleContext(enabled)}
                label={contextEnabled ? t('common.on') : t('common.off')}
              />
            </div>
            {contextEnabled && contextSummary ? (
              <p className="mt-1 rounded-lg bg-brand-50 px-2.5 py-2 text-[11px] leading-relaxed text-brand-900">{contextSummary}</p>
            ) : null}
            {sessionId ? <Badge tone="neutral" className="mt-2">{t('assistant.saved')}</Badge> : null}
          </Card>

          <Card className="p-4">
            <h2 className="text-sm font-bold text-ink-950">{t('assistant.speakReplies')}</h2>
            <div className="mt-2">
              <Toggle
                checked={autoSpeak}
                onChange={setAutoSpeak}
                label={autoSpeak ? t('common.on') : t('common.off')}
              />
            </div>
            {autoSpeak ? <p className="mt-1 text-[11px] text-ink-500">{t('assistant.voiceLangNote', { language: language.toUpperCase() })}</p> : null}
            {autoSpeak ? (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => window.speechSynthesis.cancel()}>
                <VolumeX className="h-4 w-4" aria-hidden="true" />
                {t('assistant.stopSpeaking')}
              </Button>
            ) : (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-500">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('assistant.speakReplies')}
              </p>
            )}
          </Card>

          <InfoNote tone="warning" title={t('common.warning')}>
            {t('assistant.urgentNote')}
          </InfoNote>
        </aside>
      </div>

      <InfoNote tone="neutral">{t('assistant.disclaimer')}</InfoNote>

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={() => void clear()}
        title={t('assistant.clear')}
        description={t('assistant.clearConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={clearing}
        danger
      />
    </div>
  );
}
