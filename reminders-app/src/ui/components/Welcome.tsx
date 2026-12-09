/**
 * Bienvenida: crear cuenta (nombre + correo + contraseña) o entrar.
 * Obligatoria antes de usar la app; la cuenta vive en Supabase Auth.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PASSWORD_MIN, validateEmail, validateName, validatePassword } from '../../services/AccountService';
import { useApp } from '../../state/AppContext';
import { toUserMessage } from '../../utils/errors';
import { Reveal, Starfield, useReduceMotion } from '../motion';
import { alpha, families, font, radius, spacing } from '../theme/theme';
import { Core } from './Core';
import { AppText, Button, Segmented } from './primitives';

type Mode = 'register' | 'login';

export function Welcome() {
  const { container, palette: p, signIn } = useApp();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [mode, setMode] = useState<Mode>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float, reduce]);

  const nameError = touched && mode === 'register' ? validateName(name) : null;
  const emailError = touched ? validateEmail(email) : null;
  const passwordError = touched ? (mode === 'register' ? validatePassword(password) : password ? null : 'Escribe tu contraseña.') : null;

  const submit = async () => {
    setTouched(true);
    setError(null);
    if ((mode === 'register' && (validateName(name) || validatePassword(password))) || validateEmail(email) || !password) return;
    setBusy(true);
    try {
      const account = mode === 'register' ? await container.account.register(name, email, password) : await container.account.login(email, password);
      signIn(account);
    } catch (e) {
      setError(toUserMessage(e));
      setBusy(false);
    }
  };

  const input = (err: string | null) => [
    font.body,
    {
      color: p.text,
      backgroundColor: alpha(p.bg, 0.75),
      borderWidth: 1,
      borderColor: err ? p.danger : alpha(p.primary, 0.35),
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      height: 52,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: p.bgDeep }}>
      <Starfield density={150} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
          <Animated.View style={{ alignItems: 'center', transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
            <Core size={170} state={busy ? 'thinking' : 'idle'} color={p.primary} accent={p.secondary} />
          </Animated.View>

          <Reveal index={1}>
            <AppText variant="tiny" color="secondary" style={{ textAlign: 'center', marginTop: spacing.md }}>
              Estación de recordatorios · Órbita
            </AppText>
          </Reveal>
          <Reveal index={2}>
            <AppText variant="display" style={{ textAlign: 'center', fontSize: 38, lineHeight: 42 }}>
              {mode === 'register' ? 'Únete a la' : 'Bienvenido de'}
            </AppText>
            <AppText variant="display" color="primary" style={{ textAlign: 'center', fontSize: 38, lineHeight: 44 }}>
              {mode === 'register' ? 'tripulación.' : 'vuelta.'}
            </AppText>
          </Reveal>

          <Reveal index={3} style={{ marginTop: spacing.lg }}>
            <Segmented<Mode>
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
              }}
              options={[
                { value: 'register', label: 'Crear cuenta' },
                { value: 'login', label: 'Ya tengo cuenta' },
              ]}
            />
          </Reveal>

          {mode === 'register' && (
          <Reveal index={4} style={{ marginTop: spacing.lg, gap: 6 }}>
            <AppText variant="tiny" color="muted">
              Tu nombre
            </AppText>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Cómo quieres que te llame"
              placeholderTextColor={p.textFaint}
              accessibilityLabel="Tu nombre"
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={30}
              returnKeyType="next"
              style={input(nameError)}
            />
            {!!nameError && (
              <AppText variant="small" color="danger">
                {nameError}
              </AppText>
            )}
          </Reveal>
          )}

          <Reveal index={5} style={{ marginTop: mode === 'register' ? spacing.md : spacing.lg, gap: 6 }}>
            <AppText variant="tiny" color="muted">
              Tu correo
            </AppText>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tucorreo@ejemplo.com"
              placeholderTextColor={p.textFaint}
              accessibilityLabel="Tu correo"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              returnKeyType="next"
              style={input(emailError)}
            />
            {!!emailError && (
              <AppText variant="small" color="danger">
                {emailError}
              </AppText>
            )}
          </Reveal>

          <Reveal index={6} style={{ marginTop: spacing.md, gap: 6 }}>
            <AppText variant="tiny" color="muted">
              Tu contraseña
            </AppText>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={mode === 'register' ? `Mínimo ${PASSWORD_MIN} caracteres` : 'Tu contraseña'}
                placeholderTextColor={p.textFaint}
                accessibilityLabel="Tu contraseña"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                textContentType={mode === 'register' ? 'newPassword' : 'password'}
                secureTextEntry={!show}
                maxLength={72}
                onSubmitEditing={submit}
                style={[input(passwordError), { flex: 1 }]}
              />
              <Pressable
                onPress={() => setShow((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                style={{ width: 52, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: alpha(p.primary, 0.35), alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(p.bg, 0.75) }}
              >
                <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={p.primary} />
              </Pressable>
            </View>
            <AppText variant="small" color={passwordError ? 'danger' : 'faint'}>
              {passwordError ?? 'Es tu llave para entrar: no la compartas. Supabase la guarda cifrada.'}
            </AppText>
          </Reveal>

          {!!error && (
            <Reveal from="scale" style={{ marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: p.danger, backgroundColor: alpha(p.danger, 0.1) }}>
              <AppText variant="small" style={{ color: p.text }}>
                {error}
              </AppText>
            </Reveal>
          )}

          <Reveal index={7} style={{ marginTop: spacing.lg }}>
            <Button title={mode === 'register' ? 'Despegar' : 'Entrar'} icon={mode === 'register' ? 'rocket-outline' : 'log-in-outline'} loading={busy} onPress={submit} />
          </Reveal>
          <Reveal index={8}>
            <AppText variant="small" color="faint" style={{ textAlign: 'center', marginTop: spacing.md }}>
              {mode === 'register' ? 'Tu cuenta y tus recordatorios se guardan en la base de datos de la app (Supabase) para que no se pierdan.' : '¿Móvil nuevo? Entra con el mismo correo y contraseña y recuperarás tus recordatorios.'}
            </AppText>
          </Reveal>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
