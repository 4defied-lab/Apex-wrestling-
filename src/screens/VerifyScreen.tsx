import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';

export function VerifyScreen() {
  const session = useSession();
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [changing, setChanging] = useState(false);

  return (
    <SafeAreaView style={styles.safe}>
      <Text style={styles.kicker}>RINGLOX</Text>
      <Text style={styles.title}>Check your email</Text>
      <Text style={styles.copy}>
        We sent a 6-digit code to {session.world?.email ?? 'your email'}. It expires in 10 minutes.
      </Text>
      <Text style={styles.label}>Code</Text>
      <TextInput
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
        style={styles.input}
        placeholder="000000"
        placeholderTextColor={colors.secondary}
      />
      {session.error ? <Text style={styles.error}>{session.error}</Text> : null}
      <Pressable style={styles.button} onPress={() => void session.verifyEmail(code)}>
        <Text style={styles.buttonText}>Verify</Text>
      </Pressable>
      <Pressable onPress={() => void session.resendCode()}>
        <Text style={styles.link}>Resend code</Text>
      </Pressable>
      {changing ? (
        <View>
          <Text style={styles.label}>New email</Text>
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
          <Pressable style={styles.button} onPress={() => void session.changeEmail(email)}>
            <Text style={styles.buttonText}>Send a code there</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setChanging(true)}>
          <Text style={styles.link}>Change email</Text>
        </Pressable>
      )}
      <Pressable onPress={session.logout}>
        <Text style={styles.link}>Sign out</Text>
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
