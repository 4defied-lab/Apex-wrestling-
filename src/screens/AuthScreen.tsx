import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';

export function AuthScreen() {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');

  return (
    <SafeAreaView style={styles.safe}>
      <Text style={styles.kicker}>LIVE CARD</Text>
      <Text style={styles.title}>{mode === 'in' ? 'Sign in' : 'Create account'}</Text>
      <Text style={styles.copy}>One wrestler to an email. The ban sticks to that address.</Text>
      <Text style={styles.label}>Email</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        style={styles.input}
        placeholder="you@example.com"
        placeholderTextColor={colors.secondary}
      />
      <Text style={styles.label}>Password</Text>
      <TextInput
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        style={styles.input}
        placeholder="At least 6 characters"
        placeholderTextColor={colors.secondary}
      />
      {session.error ? <Text style={styles.error}>{session.error}</Text> : null}
      <Pressable
        style={styles.button}
        onPress={() => void (mode === 'in' ? session.login(email, password) : session.register(email, password))}
      >
        <Text style={styles.buttonText}>{mode === 'in' ? 'Sign in' : 'Create account'}</Text>
      </Pressable>
      <Pressable onPress={() => setMode(mode === 'in' ? 'up' : 'in')}>
        <Text style={styles.link}>{mode === 'in' ? 'Need an account? Create one' : 'Already booked? Sign in'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, padding: 24 },
  kicker: { color: colors.gold, fontWeight: '700', letterSpacing: 2, marginTop: 24 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', marginTop: 8 },
  copy: { color: colors.secondary, marginTop: 8, marginBottom: 16 },
  label: { color: colors.secondary, fontWeight: '700', marginTop: 12 },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  button: { marginTop: 20, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: colors.background, fontWeight: '800' },
  link: { color: colors.gold, marginTop: 16, fontWeight: '700' },
  error: { color: colors.heel, marginTop: 12, fontWeight: '700' },
});
