import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AssistantResponse, PendingAction } from '../../ai/AssistantEngine';
import type { SuggestedChange } from '../../ai/organizer';
import { categoryMeta, PRIORITY_META } from '../../domain/catalog';
import { localDateOf } from '../../domain/dates';
import { describeRecurrence } from '../../domain/recurrence';
import { useApp } from '../../state/AppContext';
import { AppText, Button, Chip, IconButton } from '../../ui/components/primitives';
import { VoiceOrb, type OrbState } from '../../ui/components/VoiceOrb';
import { radius, spacing, font } from '../../ui/theme/theme';
import { AppError, toUserMessage } from '../../utils/errors';
import { formatLongDate, formatRelativeDate } from '../../utils/format';
import { speechToText, textToSpeech } from '../../voice/speech';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: AssistantResponse;
}

const SUGGESTIONS = ['¿Qué tengo que hacer hoy?', '¿Cuál es mi próximo recordatorio?', 'Recuérdame estudiar inglés mañana a las seis', 'Organiza mi día'];

let msgSeq = 0;
const newId = () => `m${++msgSeq}`;

export default function AssistantScreen() {
  const { container, settings, palette: p } = useApp();
  const params = useLocalSearchParams<{ listen?: string }>();
  const [engine] = useState(() => container.createAssistant());
  const [messages, setMessages] = useState<Message[]>([]);
  const [orb, setOrb] = useState<OrbState>('idle');
  const [level, setLevel] = useState(-2);
  const [partial, setPartial] = useState('');
  const [input, setInput] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);
  const finalText = useRef('');
  // Se evalúa en cada render: refleja al momento los cambios en Ajustes > IA.
  const aiOn = container.getAiTransport() !== null;

  const push = useCallback((m: Message) => {
    setMessages((ms) => [...ms, m]);
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60);
  }, []);

  const respond = useCallback(
    (res: AssistantResponse, speak: boolean) => {
      const id = newId();
      push({ id, role: 'assistant', text: res.text, response: res });
      setActiveId(res.action || res.organizer || res.openEditor ? id : null);
      if (speak && settings.voiceEnabled && settings.speakResponses) {
        setOrb('speaking');
        textToSpeech.speak(res.text, { language: settings.voiceLanguage, rate: settings.voiceRate, voice: settings.voiceId, onDone: () => setOrb('idle') });
      } else {
        setOrb('idle');
      }
      if (res.openEditor) {
        router.push({ pathname: '/reminder/[id]', params: { id: 'new', draft: JSON.stringify(res.openEditor) } });
      }
    },
    [push, settings],
  );

  const send = useCallback(
    async (text: string, viaVoice: boolean) => {
      const t = text.trim();
      if (!t) return;
      setInput('');
      setPartial('');
      push({ id: newId(), role: 'user', text: t });
      setOrb('thinking');
      try {
        respond(await engine.handle(t), viaVoice);
      } catch (e) {
        respond({ text: toUserMessage(e), error: true }, viaVoice);
      }
    },
    [engine, push, respond],
  );

  const run = useCallback(
    async (fn: () => AssistantResponse | Promise<AssistantResponse>) => {
      setOrb('thinking');
      setActiveId(null);
      try {
        respond(await fn(), orb === 'speaking' || settings.speakResponses);
      } catch (e) {
        respond({ text: toUserMessage(e), error: true }, false);
      }
    },
    [respond, orb, settings.speakResponses],
  );

  const startListening = useCallback(async () => {
    if (!settings.voiceEnabled) {
      respond({ text: 'El asistente de voz está desactivado. Actívalo en Ajustes → Asistente de voz, o escríbeme.' }, false);
      return;
    }
    textToSpeech.stop();
    if (!speechToText.isAvailable()) {
      respond({ text: toUserMessage(new AppError('voice_unavailable', '')) + ' Puedes escribirme.', error: true }, false);
      return;
    }
    if (!(await speechToText.ensurePermission())) {
      respond({ text: toUserMessage(new AppError('voice_permission', '')), error: true }, false);
      return;
    }
    finalText.current = '';
    setPartial('');
    setOrb('listening');
    speechToText.start(settings.voiceLanguage, {
      onPartial: setPartial,
      onFinal: (t) => {
        finalText.current = t;
        setPartial(t);
      },
      onVolume: setLevel,
      onError: (err) => {
        if (err.message !== 'No he oído nada.') respond({ text: err.message, error: true }, false);
      },
      onEnd: () => {
        setLevel(-2);
        const t = finalText.current;
        if (t) send(t, true);
        else setOrb((o) => (o === 'listening' ? 'idle' : o));
      },
    });
  }, [settings, respond, send]);

  const onOrbPress = () => {
    if (orb === 'listening') speechToText.stop();
    else if (orb === 'speaking') {
      textToSpeech.stop();
      setOrb('idle');
    } else if (orb === 'idle') startListening();
  };

  // El botón de voz de Inicio abre esta pantalla con ?listen=… para empezar a escuchar.
  // Se espera a que termine la transición de pantalla antes de abrir el micrófono.
  const startRef = useRef(startListening);
  useEffect(() => {
    startRef.current = startListening;
  });
  useEffect(() => {
    if (!params.listen) return;
    const t = setTimeout(() => startRef.current(), 350);
    return () => clearTimeout(t);
  }, [params.listen]);

  useEffect(
    () => () => {
      textToSpeech.stop();
      try {
        speechToText.abort();
      } catch {
        /* nada que abortar */
      }
    },
    [],
  );

  const compact = messages.length > 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: p.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
          <AppText variant="title" style={{ flex: 1 }} accessibilityRole="header">
            Asistente
          </AppText>
          <Pressable
            onPress={() => router.push('/settings/ai')}
            accessibilityRole="button"
            accessibilityLabel={aiOn ? 'Gemini activo. Abrir ajustes de IA' : 'Sin IA. Configurar Gemini'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: aiOn ? `${p.success}22` : p.surfaceAlt }}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: aiOn ? p.success : p.textFaint }} />
            <AppText variant="small" style={{ fontWeight: '600', color: aiOn ? p.success : p.textMuted }}>
              {aiOn ? 'Gemini' : 'Sin IA · Configurar'}
            </AppText>
          </Pressable>
          {compact && (
            <IconButton
              icon="refresh"
              label="Nueva conversación"
              onPress={() => {
                engine.reset();
                setMessages([]);
                setActiveId(null);
              }}
            />
          )}
        </View>

        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.md, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md }}>
              <AppText variant="h2" style={{ textAlign: 'center' }}>
                ¿En qué te ayudo?
              </AppText>
              <AppText color="muted" style={{ textAlign: 'center', maxWidth: 300 }}>
                Pulsa el micrófono y habla, o escríbeme abajo. Te pediré confirmación antes de cambiar nada.
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: spacing.sm }}>
                {SUGGESTIONS.map((s) => (
                  <Chip key={s} label={s} onPress={() => send(s, false)} />
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <Bubble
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

        <View style={{ alignItems: 'center', paddingTop: compact ? 0 : spacing.sm }}>
          {(orb === 'listening' || partial) && (
            <AppText color="muted" style={{ paddingHorizontal: spacing.xl, textAlign: 'center', fontStyle: 'italic' }} accessibilityLiveRegion="polite">
              {partial || 'Escuchando…'}
            </AppText>
          )}
          {orb === 'thinking' && (
            <AppText color="muted" accessibilityLiveRegion="polite">
              Pensando…
            </AppText>
          )}
          <VoiceOrb state={orb} level={level} onPress={onOrbPress} size={compact ? 64 : 120} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Escribe un mensaje…"
            placeholderTextColor={p.textFaint}
            accessibilityLabel="Mensaje para el asistente"
            multiline
            onSubmitEditing={() => send(input, false)}
            blurOnSubmit
            returnKeyType="send"
            style={[font.body, { flex: 1, color: p.text, backgroundColor: p.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: p.border, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 12, maxHeight: 120 }]}
          />
          <Pressable
            onPress={() => send(input, false)}
            disabled={!input.trim() || orb === 'thinking'}
            accessibilityRole="button"
            accessibilityLabel="Enviar"
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: input.trim() ? p.primary : p.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="arrow-up" size={22} color={input.trim() ? p.onPrimary : p.textFaint} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({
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
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: spacing.md }}>
      <View
        accessible
        accessibilityLabel={`${mine ? 'Tú' : 'Asistente'}: ${msg.text}`}
        style={{
          maxWidth: '88%',
          backgroundColor: mine ? p.primary : res?.error ? `${p.danger}1A` : p.surface,
          borderWidth: mine ? 0 : 1,
          borderColor: res?.error ? `${p.danger}55` : p.border,
          paddingHorizontal: spacing.md,
          paddingVertical: 10,
          borderRadius: radius.lg,
          borderBottomRightRadius: mine ? 6 : radius.lg,
          borderBottomLeftRadius: mine ? radius.lg : 6,
        }}
      >
        <AppText style={{ color: mine ? p.onPrimary : p.text }}>{msg.text}</AppText>
      </View>

      {action?.kind === 'confirm_create' && (
        <View style={{ width: '88%', marginTop: spacing.sm, backgroundColor: p.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: p.primary, padding: spacing.md, gap: 6 }}>
          <AppText variant="tiny" color="primary">
            VISTA PREVIA
          </AppText>
          <AppText variant="h3">{action.draft.title}</AppText>
          <Row icon="calendar-outline" text={formatLongDate(action.draft.date).replace(/^./, (c) => c.toUpperCase())} />
          <Row icon="time-outline" text={action.draft.time} />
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

      {action?.kind === 'choose_time' && active && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {action.options.map((t) => (
            <Button key={t} title={t} compact variant="secondary" icon="time-outline" onPress={() => onChooseTime(t)} />
          ))}
          <Button title="Otra hora…" compact variant="ghost" onPress={() => onEdit(action)} />
        </View>
      )}

      {action?.kind === 'choose_reminder' && active && (
        <View style={{ width: '88%', gap: spacing.sm, marginTop: spacing.sm }}>
          {action.candidates.map((r) => (
            <Button key={r.id} title={`${r.title} · ${formatRelativeDate(r.date, today)} ${r.time}`} compact variant="secondary" onPress={() => onChooseReminder(r.id)} />
          ))}
          <Button title="Ninguno" compact variant="ghost" onPress={onCancel} />
        </View>
      )}

      {(action?.kind === 'confirm_complete' || action?.kind === 'confirm_delete' || action?.kind === 'confirm_reschedule' || action?.kind === 'confirm_change' || action?.kind === 'organizer_consent') && active && (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
          <Button title={action.kind === 'confirm_delete' ? 'Eliminar' : action.kind === 'organizer_consent' ? 'Aceptar y enviar' : 'Sí, hazlo'} variant={action.kind === 'confirm_delete' ? 'danger' : 'primary'} compact onPress={onConfirm} />
          <Button title="No" compact variant="secondary" onPress={onCancel} />
        </View>
      )}

      {res?.organizer && (
        <View style={{ width: '92%', marginTop: spacing.sm, backgroundColor: p.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: p.border, padding: spacing.md, gap: spacing.sm }}>
          {res.organizer.order.length > 0 && (
            <>
              <AppText variant="tiny" color="primary">
                ORDEN SUGERIDO
              </AppText>
              {res.organizer.order.map((o, i) => (
                <View key={o.reminderId} style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <AppText style={{ fontWeight: '700', color: p.primary, width: 18 }}>{i + 1}</AppText>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontWeight: '600' }}>{o.title}</AppText>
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
              <AppText variant="tiny" style={{ color: p.warning }}>
                POSIBLES CONFLICTOS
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
                CAMBIOS PROPUESTOS (REQUIEREN TU CONFIRMACIÓN)
              </AppText>
              {res.organizer.changes.map((c, i) => (
                <View key={`${c.reminderId}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="small" style={{ fontWeight: '600' }}>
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
              • {t}
            </AppText>
          ))}
          <AppText variant="small" color="faint">
            Se enviaron {res.organizer.sentCount} tareas (sin notas) a Gemini.
          </AppText>
        </View>
      )}
    </View>
  );
}

function Row({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const p = useApp().palette;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name={icon} size={14} color={p.textMuted} />
      <AppText variant="small" color="muted" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}
