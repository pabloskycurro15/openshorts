/**
 * Núcleo: el asistente a pantalla completa. Un átomo de energía flotando en
 * el espacio; se toca para hablar (sin botón de micrófono). Debajo, la
 * transcripción en estilo HUD. Puede consultar y modificar recordatorios
 * (siempre con confirmación), navegar por la app y cambiar ajustes.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AssistantResponse, PendingAction } from '../../ai/AssistantEngine';
import type { AppScreen, SettingChange } from '../../ai/commands';
import type { SuggestedChange } from '../../ai/organizer';
import type { AppSettings } from '../../data/settings';
import { categoryMeta, PRIORITY_META } from '../../domain/catalog';
import { localDateOf } from '../../domain/dates';
import type { MemoryItem } from '../../domain/memory';
import type { LocalDate } from '../../domain/types';
import { describeRecurrence } from '../../domain/recurrence';
import { useApp } from '../../state/AppContext';
import { Core, type CoreState } from '../../ui/components/Core';
import { AppText, Button, ScalePressable } from '../../ui/components/primitives';
import { Reveal, Starfield, useLoop, useReduceMotion } from '../../ui/motion';
import { alpha, families, font, radius, spacing } from '../../ui/theme/theme';
import { AppError, toUserMessage } from '../../utils/errors';
import { formatLongDate, formatRelativeDate } from '../../utils/format';
import { speechToText, textToSpeech } from '../../voice/speech';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: AssistantResponse;
}

const SUGGESTIONS = ['¿Qué tengo hoy?', 'Mi próximo recordatorio', 'Recuérdame estudiar inglés mañana a las seis', 'Organiza mi día', 'Abre el calendario', '¿Qué tengo vencido?'];

const CORE_SIZE = 250;

/** Dictado: se da por terminado tras este silencio, sin límite corto de duración. */
const SILENCE_MS = 3500;
const NO_SPEECH_MS = 12_000;
const MAX_DICTATION_MS = 5 * 60_000;
/** Tope de un mensaje (muy por encima de lo que se escribe o dicta de una vez). */
const MESSAGE_MAX = 60_000;

let msgSeq = 0;
const newId = () => `m${++msgSeq}`;

const SCREEN_ROUTES: Record<AppScreen, string> = {
  home: '/(tabs)',
  calendar: '/(tabs)/calendar',
  assistant: '/(tabs)/assistant',
  settings: '/(tabs)/settings',
  notifications: '/settings/notifications',
  ai: '/settings/ai',
  voice: '/settings/voice',
  categories: '/settings/categories',
  jarvis: '/settings/jarvis',
  sync: '/settings/account',
  about: '/settings/about',
  new: '/reminder/new',
  memory: '/memory',
  plan: '/plan',
  tools: '/tools',
  trips: '/trips',
  scan: '/scan',
  automations: '/automations',
  profiles: '/profiles',
  backups: '/backups',
};

function settingPatch(c: SettingChange): Partial<AppSettings> {
  switch (c.key) {
    case 'theme':
      return { themeMode: c.value };
    case 'sound':
      return { notificationSound: c.value };
    case 'vibration':
      return { notificationVibration: c.value };
    case 'speak':
      return { speakResponses: c.value };
    case 'accent':
      return { accentColor: c.value };
  }
}

function navigateTo(screen: AppScreen, date: LocalDate | null) {
  if (screen === 'assistant') return;
  const pathname = SCREEN_ROUTES[screen];
  router.push((screen === 'calendar' && date ? { pathname, params: { date } } : pathname) as Href);
}

const STATUS: Record<CoreState, string> = {
  idle: 'Toca el núcleo para hablar',
  listening: 'Escuchando',
  thinking: 'Procesando',
  speaking: 'Respondiendo · toca para callar',
};

export default function AssistantScreen() {
  const { container, settings, updateSettings, palette: p } = useApp();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const params = useLocalSearchParams<{ listen?: string }>();
  const [engine] = useState(() => container.createAssistant());
  const [messages, setMessages] = useState<Message[]>([]);
  const [orb, setOrb] = useState<CoreState>('idle');
  const [level, setLevel] = useState(0);
  const [partial, setPartial] = useState('');
  const [input, setInput] = useState('');
  const [inputHeight, setInputHeight] = useState(44);
  const [typing, setTyping] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);
  const finalText = useRef('');
  const listenEnd = useRef(0);
  /** Evita enviar dos mensajes a la vez (toque doble, dictado que acaba dos veces). */
  const busy = useRef(false);
  const listenGuard = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiOn = container.getAiTransport() !== null;
  const compact = messages.length > 0;

  // El núcleo se encoge y sube cuando empieza la conversación.
  const [shrink] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(shrink, { toValue: compact ? 1 : 0, useNativeDriver: true, friction: 9, tension: 40 }).start();
  }, [compact, shrink]);
  const coreScale = shrink.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] });

  // Entrada: el núcleo "se enciende" desde un punto.
  const [boot] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    Animated.timing(boot, { toValue: 1, duration: 1100, easing: Easing.out(Easing.exp), useNativeDriver: true }).start();
  }, [boot]);

  // Panel de texto desplegable.
  const [typeAnim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(typeAnim, { toValue: typing ? 1 : 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [typing, typeAnim]);

  // Recupera la conversación anterior al abrir la pantalla.
  useEffect(() => {
    let alive = true;
    engine.restore().then((turns) => {
      if (!alive || !turns.length) return;
      const old = turns.slice(-40).map((t): Message => ({ id: newId(), role: t.role === 'user' ? 'user' : 'assistant', text: t.text }));
      setMessages((ms) => (ms.length ? ms : old));
      setTimeout(() => list.current?.scrollToEnd({ animated: false }), 80);
    });
    return () => {
      alive = false;
    };
  }, [engine]);

  const push = useCallback((m: Message) => {
    // En pantalla, los últimos mensajes; la IA usa además su propio historial.
    setMessages((ms) => [...ms, m].slice(-80));
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  const applyEffects = useCallback(
    (res: AssistantResponse) => {
      const fx = res.effects;
      if (fx?.settings) updateSettings(settingPatch(fx.settings));
      if (fx?.navigate) {
        const { screen, date } = fx.navigate;
        setTimeout(() => navigateTo(screen, date), 650);
      }
    },
    [updateSettings],
  );

  const respond = useCallback(
    (res: AssistantResponse, speak: boolean) => {
      const id = newId();
      push({ id, role: 'assistant', text: res.text, response: res });
      setActiveId(res.action || res.organizer || res.openEditor ? id : null);
      // Un ajuste de "callar" debe respetarse ya en esta misma respuesta.
      const speakNow = res.effects?.settings?.key === 'speak' ? res.effects.settings.value : settings.speakResponses;
      if (speak && settings.voiceEnabled && speakNow) {
        setOrb('speaking');
        textToSpeech.speak(res.text, { language: settings.voiceLanguage, rate: settings.voiceRate, voice: settings.voiceId, onDone: () => setOrb('idle') });
      } else {
        setOrb('idle');
      }
      applyEffects(res);
      if (res.openEditor) {
        router.push({ pathname: '/reminder/[id]', params: { id: 'new', draft: JSON.stringify(res.openEditor) } });
      }
    },
    [push, settings, applyEffects],
  );

  const send = useCallback(
    async (text: string, viaVoice: boolean) => {
      const t = text.trim();
      if (!t || busy.current) return;
      busy.current = true;
      textToSpeech.unlock(); // dentro del toque: permite hablar en iPhone
      textToSpeech.stop();
      setInput('');
      setPartial('');
      push({ id: newId(), role: 'user', text: t });
      setOrb('thinking');
      // Habla también cuando se escribe (si "Leer respuestas" está activado).
      void viaVoice;
      try {
        respond(await engine.handle(t), true);
      } catch (e) {
        respond({ text: toUserMessage(e), error: true }, true);
      } finally {
        busy.current = false;
      }
    },
    [engine, push, respond],
  );

  const run = useCallback(
    async (fn: () => AssistantResponse | Promise<AssistantResponse>) => {
      setOrb('thinking');
      setActiveId(null);
      try {
        respond(await fn(), settings.speakResponses);
      } catch (e) {
        respond({ text: toUserMessage(e), error: true }, false);
      }
    },
    [respond, settings.speakResponses],
  );

  const startListening = useCallback(async () => {
    if (!settings.voiceEnabled) {
      respond({ text: 'La voz está desactivada. Actívala en Ajustes → Asistente de voz, o escríbeme con el teclado.' }, false);
      return;
    }
    textToSpeech.stop();
    if (!speechToText.isAvailable()) {
      respond({ text: toUserMessage(new AppError('voice_unavailable', '')) + ' Puedes escribirme con el teclado.', error: true }, false);
      setTyping(true);
      return;
    }
    if (!(await speechToText.ensurePermission())) {
      respond({ text: toUserMessage(new AppError('voice_permission', '')), error: true }, false);
      return;
    }
    finalText.current = '';
    setPartial('');
    setOrb('listening');
    // Se escucha hasta que hay un silencio claro. Si el navegador no avisa de que
    // terminó, se envía igualmente lo oído: nunca se pierde ni se queda bloqueado.
    listenEnd.current = Date.now() + MAX_DICTATION_MS;
    const arm = (ms: number) => {
      if (listenGuard.current) clearTimeout(listenGuard.current);
      listenGuard.current = setTimeout(
        () => {
          try {
            speechToText.stop();
          } catch {
            /* ya parado */
          }
          listenGuard.current = setTimeout(() => {
            listenGuard.current = null;
            try {
              speechToText.abort();
            } catch {
              /* ya parado */
            }
            finishListening();
          }, 1500);
        },
        Math.max(0, Math.min(ms, listenEnd.current - Date.now())),
      );
    };
    const finishListening = () => {
      setLevel(0);
      const t = finalText.current;
      finalText.current = '';
      if (t) send(t, true);
      else setOrb((o) => (o === 'listening' ? 'idle' : o));
    };
    const heard = (t: string) => {
      if (!listenGuard.current) return;
      finalText.current = t;
      setPartial(t);
      arm(SILENCE_MS);
    };
    arm(NO_SPEECH_MS);
    speechToText.start(settings.voiceLanguage, {
      onPartial: heard,
      onFinal: heard,
      // El reconocedor da el volumen entre -2 y 10 aprox.
      onVolume: (v) => setLevel(Math.max(0, Math.min(1, (v + 2) / 12))),
      onError: (err) => {
        if (err.message !== 'No he oído nada.') respond({ text: err.message, error: true }, false);
      },
      onEnd: () => {
        if (!listenGuard.current) return; // ya lo resolvió el temporizador
        clearTimeout(listenGuard.current);
        listenGuard.current = null;
        finishListening();
      },
    });
  }, [settings, respond, send]);

  const onCorePress = () => {
    textToSpeech.unlock();
    if (orb === 'listening') speechToText.stop();
    else if (orb === 'speaking') {
      textToSpeech.stop();
      setOrb('idle');
    } else if (orb === 'idle') startListening();
  };

  const startRef = useRef(startListening);
  useEffect(() => {
    startRef.current = startListening;
  });
  useEffect(() => {
    if (!params.listen) return;
    const t = setTimeout(() => startRef.current(), 450);
    return () => clearTimeout(t);
  }, [params.listen]);

  useEffect(
    () => () => {
      if (listenGuard.current) clearTimeout(listenGuard.current);
      textToSpeech.stop();
      try {
        speechToText.abort();
      } catch {
        /* nada que abortar */
      }
    },
    [],
  );

  const reset = () => {
    engine.newConversation().catch(() => undefined);
    setMessages([]);
    setActiveId(null);
  };

  const bottomPad = Math.max(insets.bottom, 10) + 84;

  return (
    <View style={{ flex: 1, backgroundColor: p.bgDeep }}>
      <Starfield density={130} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* HUD superior */}
        <Reveal from="scale" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm }}>
          <LiveDot color={p.primary} />
          <AppText variant="tiny" color="primary" style={{ flex: 1 }} accessibilityRole="header">
            Núcleo
          </AppText>
          <ScalePressable
            onPress={() => router.push('/settings/ai')}
            accessibilityRole="button"
            accessibilityLabel={aiOn ? 'Cerebro: Gemini. Abrir ajustes' : 'Cerebro local. Configurar Gemini'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: alpha(aiOn ? p.primary : p.secondary, 0.5), backgroundColor: alpha(aiOn ? p.primary : p.secondary, 0.08) }}
          >
            <Ionicons name={aiOn ? 'sparkles' : 'hardware-chip-outline'} size={12} color={aiOn ? p.primary : p.secondary} />
            <AppText variant="tiny" style={{ color: aiOn ? p.primary : p.secondary }}>
              {aiOn ? 'Gemini' : 'Local · conectar Gemini'}
            </AppText>
          </ScalePressable>
          {compact && (
            <ScalePressable onPress={reset} accessibilityRole="button" accessibilityLabel="Nueva conversación" style={{ padding: 6 }}>
              <Ionicons name="refresh" size={18} color={p.textMuted} />
            </ScalePressable>
          )}
        </Reveal>

        {/* Núcleo */}
        <Animated.View style={{ height: compact ? CORE_SIZE * 0.56 : CORE_SIZE + 40, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable
            onPress={onCorePress}
            accessibilityRole="button"
            accessibilityLabel={orb === 'listening' ? 'Dejar de escuchar' : orb === 'speaking' ? 'Callar' : 'Hablar con el asistente'}
            accessibilityHint="Toca el núcleo para dictar una orden"
          >
            <Animated.View style={{ opacity: boot, transform: [{ scale: Animated.multiply(coreScale, boot.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] })) }] }}>
              <Core size={CORE_SIZE} state={orb} level={level} color={p.primary} accent={p.secondary} />
            </Animated.View>
          </Pressable>
        </Animated.View>

        {/* Estado y transcripción en vivo */}
        <View style={{ alignItems: 'center', paddingHorizontal: spacing.xl, minHeight: 36 }}>
          <StatusLine text={STATUS[orb]} color={orb === 'thinking' ? p.secondary : p.primary} />
          {!!partial && (
            <AppText style={{ textAlign: 'center', marginTop: 4, fontFamily: families.medium, color: p.text }} accessibilityLiveRegion="polite">
              «{partial.length > 160 ? `…${partial.slice(-160)}` : partial}»
            </AppText>
          )}
        </View>

        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          style={{ flex: 1 }}
          // Lista corta: se pinta entera y siempre se baja al último mensaje.
          initialNumToRender={80}
          maxToRenderPerBatch={80}
          windowSize={41}
          removeClippedSubviews={false}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm }}>
              <Reveal index={2}>
                <AppText color="muted" style={{ textAlign: 'center', maxWidth: 310 }}>
                  Cuéntame todo de una vez, aunque sea largo: creo varios recordatorios, respondo preguntas, te ayudo a estudiar y recuerdo lo importante. Antes de modificar tus recordatorios te pediré confirmación.
                </AppText>
              </Reveal>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' }}>
                {SUGGESTIONS.map((s, i) => (
                  <Reveal key={s} index={3 + i} from="scale">
                    <ScalePressable
                      onPress={() => send(s, false)}
                      accessibilityRole="button"
                      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: alpha(p.primary, 0.28), backgroundColor: alpha(p.bg, 0.6) }}
                    >
                      <AppText variant="small" style={{ color: p.text }}>
                        {s}
                      </AppText>
                    </ScalePressable>
                  </Reveal>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <Line
              msg={item}
              active={item.id === activeId}
              onConfirm={() => run(() => engine.confirm())}
              onCancel={() => run(() => engine.cancel())}
              onChooseTime={(t) => run(() => engine.chooseTime(t))}
              onChooseReminder={(id) => run(() => engine.chooseReminder(id))}
              onApplyChange={(c) => run(() => engine.proposeChange(c))}
              onEdit={(action) => {
                if (action.kind === 'confirm_create' || action.kind === 'choose_time') {
                  engine.reset();
                  setActiveId(null);
                  router.push({ pathname: '/reminder/[id]', params: { id: 'new', draft: JSON.stringify(action.draft) } });
                }
              }}
            />
          )}
        />

        {/* Entrada de texto (opcional) */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: bottomPad, paddingTop: spacing.xs }}>
          <ScalePressable
            onPress={() => setTyping((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={typing ? 'Ocultar teclado' : 'Escribir en lugar de hablar'}
            style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: alpha(p.primary, 0.35), backgroundColor: alpha(p.bg, 0.7), alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={typing ? 'close' : 'text'} size={18} color={p.primary} />
          </ScalePressable>
          {typing && (
            <Animated.View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, opacity: typeAnim, transform: [{ translateX: typeAnim.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
              <TextInput
                autoFocus
                value={input}
                onChangeText={setInput}
                placeholder="Escribe lo que quieras…"
                placeholderTextColor={p.textFaint}
                accessibilityLabel="Orden para el asistente"
                multiline
                maxLength={MESSAGE_MAX}
                onKeyPress={(e) => {
                  // Con teclado físico, Intro envía y Mayús+Intro hace un salto de línea; en el móvil, Intro salta de línea.
                  const k = e.nativeEvent as unknown as KeyboardEvent;
                  if (Platform.OS !== 'web' || k.key !== 'Enter' || k.shiftKey || k.isComposing || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
                  e.preventDefault();
                  send(input, false);
                }}
                onContentSizeChange={(e) => setInputHeight(e.nativeEvent.contentSize.height)}
                style={[font.body, { flex: 1, color: p.text, backgroundColor: alpha(p.bg, 0.85), borderRadius: 22, borderWidth: 1, borderColor: alpha(p.primary, 0.35), paddingHorizontal: spacing.lg, paddingVertical: 11, height: input ? Math.min(160, Math.max(44, inputHeight + 2)) : 44 }]}
              />
              <ScalePressable
                onPress={() => send(input, false)}
                disabled={!input.trim() || orb === 'thinking'}
                accessibilityRole="button"
                accessibilityLabel="Enviar"
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: input.trim() ? p.primary : alpha(p.primary, 0.15), alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="arrow-up" size={20} color={input.trim() ? p.onPrimary : p.textFaint} />
              </ScalePressable>
            </Animated.View>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function LiveDot({ color }: { color: string }) {
  const t = useLoop(1600);
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: color,
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.2] }) }],
        }}
      />
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

/** Línea de estado que se "teclea" letra a letra al cambiar. */
function StatusLine({ text, color }: { text: string; color: string }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(text);
  const [last, setLast] = useState(text);
  if (last !== text) {
    setLast(text);
    setShown(reduce ? text : '');
  }
  useEffect(() => {
    if (shown.length >= text.length) return;
    const t = setTimeout(() => setShown(text.slice(0, shown.length + 1)), 22);
    return () => clearTimeout(t);
  }, [shown, text]);
  return (
    <AppText variant="tiny" style={{ color }} accessibilityLiveRegion="polite" accessibilityLabel={text}>
      {shown}
      <AppText variant="tiny" style={{ color: alpha(color, 0.6) }}>
        {shown.length < text.length ? '▍' : ''}
      </AppText>
    </AppText>
  );
}

function Line({
  msg,
  active,
  onConfirm,
  onCancel,
  onChooseTime,
  onChooseReminder,
  onApplyChange,
  onEdit,
}: {
  msg: Message;
  active: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onChooseTime: (t: string) => void;
  onChooseReminder: (id: string) => void;
  onApplyChange: (c: SuggestedChange) => void;
  onEdit: (a: PendingAction) => void;
}) {
  const { palette: p, settings } = useApp();
  const mine = msg.role === 'user';
  const res = msg.response;
  const action = res?.action;
  const today = localDateOf(new Date());
  const tone = res?.error ? p.danger : mine ? p.secondary : p.primary;
  const panel = { marginTop: spacing.sm, backgroundColor: alpha(p.bg, 0.82), borderRadius: radius.md, borderWidth: 1, borderColor: alpha(p.primary, 0.3), padding: spacing.md, gap: 6 } as const;

  return (
    <Reveal from={mine ? 'right' : 'left'} distance={24} style={{ marginBottom: spacing.md, alignItems: mine ? 'flex-end' : 'stretch' }}>
      <View accessible accessibilityLabel={`${mine ? 'Tú' : 'Núcleo'}: ${msg.text}`} style={{ maxWidth: mine ? '86%' : '100%', flexDirection: 'row', gap: spacing.sm }}>
        {!mine && <View style={{ width: 2, borderRadius: 1, backgroundColor: tone }} />}
        <View style={{ flexShrink: 1, alignItems: mine ? 'flex-end' : 'flex-start' }}>
          <AppText variant="tiny" style={{ color: alpha(tone, 0.85), marginBottom: 2 }}>
            {mine ? 'Tú ›' : res?.error ? '‹ Aviso' : '‹ Núcleo'}
          </AppText>
          <AppText style={{ color: mine ? p.textMuted : p.text, textAlign: mine ? 'right' : 'left', fontFamily: mine ? families.regular : families.medium }}>{msg.text}</AppText>
        </View>
      </View>

      {res?.effects?.navigate && (
        <AppText variant="tiny" color="faint" style={{ marginTop: 4, marginLeft: 10 }}>
          → navegando
        </AppText>
      )}

      {action?.kind === 'confirm_create' && (
        <View style={[panel, { borderColor: alpha(p.primary, 0.6) }]}>
          <AppText variant="tiny" color="primary">
            Vista previa
          </AppText>
          <AppText variant="h3">{action.draft.title}</AppText>
          <Row icon="calendar-outline" text={formatLongDate(action.draft.date).replace(/^./, (c) => c.toUpperCase())} />
          <Row icon="time-outline" text={action.draft.time} mono />
          <Row icon="pricetag-outline" text={`${categoryMeta(action.draft.category, settings.customCategories).label} · Prioridad ${PRIORITY_META[action.draft.priority].label.toLowerCase()}`} />
          {action.draft.recurrence.freq !== 'none' && <Row icon="repeat" text={describeRecurrence({ startDate: action.draft.date, recurrence: action.draft.recurrence })} />}
          {!!action.draft.notes && <Row icon="document-text-outline" text={action.draft.notes} />}
          {active && (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              <Button title="Guardar" icon="checkmark" compact onPress={onConfirm} style={{ flex: 1 }} />
              <Button title="Editar" variant="secondary" compact onPress={() => onEdit(action)} />
              <Button title="Cancelar" variant="ghost" compact onPress={onCancel} />
            </View>
          )}
        </View>
      )}

      {action?.kind === 'confirm_batch' && (
        <View style={[panel, { borderColor: alpha(p.primary, 0.6) }]}>
          <AppText variant="tiny" color="primary">
            {action.steps.length} {action.steps.length === 1 ? 'cambio' : 'cambios'}
          </AppText>
          {action.steps.map((s, i) => {
            const what =
              s.op === 'create'
                ? { icon: 'add-circle-outline' as const, title: s.draft.title, detail: `${formatRelativeDate(s.draft.date, today)} · ${s.draft.time}${s.draft.priority === 'urgent' ? ' · con alarma' : ''}${s.draft.recurrence.freq !== 'none' ? ` · ${describeRecurrence({ startDate: s.draft.date, recurrence: s.draft.recurrence }).toLowerCase()}` : ''}` }
                : s.op === 'complete'
                  ? { icon: 'checkmark-circle-outline' as const, title: s.reminder.title, detail: 'Marcar como completado' }
                  : s.op === 'delete'
                    ? { icon: 'trash-outline' as const, title: s.reminder.title, detail: s.reminder.recurrence.freq !== 'none' ? 'Eliminar toda la serie' : 'Eliminar' }
                    : { icon: 'arrow-forward-circle-outline' as const, title: s.reminder.title, detail: `Mover a ${formatRelativeDate(s.date ?? s.reminder.date, today)} · ${s.time ?? s.reminder.time}` };
            return (
              <View key={i} style={{ flexDirection: 'row', gap: spacing.sm, paddingVertical: 3 }}>
                <Ionicons name={what.icon} size={18} color={s.op === 'delete' ? p.danger : p.primary} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontFamily: families.semibold }}>{what.title}</AppText>
                  <AppText variant="small" color="muted">
                    {what.detail}
                  </AppText>
                </View>
              </View>
            );
          })}
          {active && (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              <Button title={action.steps.length === 1 ? 'Guardar' : 'Guardar todo'} icon="checkmark" compact onPress={onConfirm} style={{ flex: 1 }} />
              <Button title="Cancelar" variant="ghost" compact onPress={onCancel} />
            </View>
          )}
        </View>
      )}

      {!!res?.remembered?.length && <Remembered items={res.remembered} />}

      {action?.kind === 'choose_time' && active && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {action.options.map((t) => (
            <Button key={t} title={t} compact variant="amber" icon="time-outline" onPress={() => onChooseTime(t)} />
          ))}
          <Button title="Otra hora…" compact variant="ghost" onPress={() => onEdit(action)} />
        </View>
      )}

      {action?.kind === 'choose_reminder' && active && (
        <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
          {action.candidates.map((r) => (
            <Button key={r.id} title={`${r.title} · ${formatRelativeDate(r.date, today)} ${r.time}`} compact variant="secondary" onPress={() => onChooseReminder(r.id)} />
          ))}
          <Button title="Ninguno" compact variant="ghost" onPress={onCancel} />
        </View>
      )}

      {(action?.kind === 'confirm_complete' || action?.kind === 'confirm_delete' || action?.kind === 'confirm_reschedule' || action?.kind === 'confirm_change' || action?.kind === 'organizer_consent' || action?.kind === 'agenda_consent') && active && (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
          <Button title={action.kind === 'confirm_delete' ? 'Eliminar' : action.kind === 'organizer_consent' || action.kind === 'agenda_consent' ? 'Aceptar y enviar' : 'Sí, hazlo'} variant={action.kind === 'confirm_delete' ? 'danger' : 'primary'} compact onPress={onConfirm} />
          <Button title="No" compact variant="secondary" onPress={onCancel} />
        </View>
      )}

      {!!res?.reminders?.length && !action && (
        <View style={panel}>
          {res.reminders.slice(0, 8).map((r) => (
            <Pressable key={r.id} onPress={() => router.push({ pathname: '/reminder/[id]', params: { id: r.id } })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 3 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: PRIORITY_META[r.priority].color }} />
              <AppText style={{ flex: 1, fontFamily: families.medium }} numberOfLines={1}>
                {r.title}
              </AppText>
              <AppText variant="mono" color="secondary">
                {formatRelativeDate(r.date, today)} {r.time}
              </AppText>
            </Pressable>
          ))}
        </View>
      )}

      {res?.organizer && (
        <View style={[panel, { gap: spacing.sm }]}>
          {res.organizer.order.length > 0 && (
            <>
              <AppText variant="tiny" color="primary">
                Orden sugerido
              </AppText>
              {res.organizer.order.map((o, i) => (
                <View key={o.reminderId} style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <AppText variant="mono" color="secondary" style={{ width: 22 }}>
                    {String(i + 1).padStart(2, '0')}
                  </AppText>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontFamily: families.semibold }}>{o.title}</AppText>
                    {!!o.reason && (
                      <AppText variant="small" color="muted">
                        {o.reason}
                      </AppText>
                    )}
                  </View>
                </View>
              ))}
            </>
          )}
          {res.organizer.conflicts.length > 0 && (
            <>
              <AppText variant="tiny" color="secondary">
                Posibles conflictos
              </AppText>
              {res.organizer.conflicts.map((c) => (
                <AppText key={`${c.a.id}-${c.b.id}-${c.date}`} variant="small" color="muted">
                  {formatRelativeDate(c.date, today)}: «{c.a.title}» y «{c.b.title}» ({c.minutesApart} min de diferencia)
                </AppText>
              ))}
            </>
          )}
          {res.organizer.changes.length > 0 && (
            <>
              <AppText variant="tiny" color="primary">
                Cambios propuestos · requieren confirmación
              </AppText>
              {res.organizer.changes.map((c, i) => (
                <View key={`${c.reminderId}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="small" style={{ fontFamily: families.semibold }}>
                      {c.action === 'set_priority' ? `«${c.title}» → prioridad ${PRIORITY_META[c.priority!].label.toLowerCase()}` : `«${c.title}» → ${c.date ? formatRelativeDate(c.date, today) : ''} ${c.time ?? ''}`}
                    </AppText>
                    {!!c.reason && (
                      <AppText variant="small" color="faint">
                        {c.reason}
                      </AppText>
                    )}
                  </View>
                  {active && <Button title="Aplicar" compact variant="secondary" onPress={() => onApplyChange(c)} />}
                </View>
              ))}
            </>
          )}
          {res.organizer.tips.map((t) => (
            <AppText key={t} variant="small" color="muted">
              · {t}
            </AppText>
          ))}
          <AppText variant="tiny" color="faint">
            Enviadas {res.organizer.sentCount} tareas (sin notas) a Gemini
          </AppText>
        </View>
      )}
    </Reveal>
  );
}

/** Lo que se acaba de guardar en la memoria, con opción de deshacerlo. */
function Remembered({ items }: { items: MemoryItem[] }) {
  const { container, palette: p } = useApp();
  const [removed, setRemoved] = useState<string[]>([]);
  return (
    <View style={{ marginTop: spacing.sm, gap: 4 }}>
      {items.map((m) => {
        const gone = removed.includes(m.id);
        return (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name="bulb-outline" size={14} color={p.secondary} />
            <AppText variant="small" color="muted" style={{ flex: 1 }}>
              {gone ? 'Olvidado' : `Lo recordaré: ${m.text}`}
            </AppText>
            {!gone && (
              <Pressable
                onPress={() =>
                  container.ws
                    .removeMemory(m.id)
                    .then(() => setRemoved((r) => [...r, m.id]))
                    .catch(() => undefined)
                }
                accessibilityRole="button"
                accessibilityLabel={`Olvidar: ${m.text}`}
                hitSlop={10}
              >
                <AppText variant="small" color="secondary">
                  Deshacer
                </AppText>
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Row({ icon, text, mono }: { icon: keyof typeof Ionicons.glyphMap; text: string; mono?: boolean }) {
  const p = useApp().palette;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name={icon} size={14} color={p.textMuted} />
      <AppText variant={mono ? 'mono' : 'small'} color={mono ? 'secondary' : 'muted'} style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}
