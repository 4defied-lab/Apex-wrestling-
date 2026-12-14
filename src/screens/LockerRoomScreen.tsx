import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AlignmentBadge } from '../components/AlignmentBadge';
import { Avatar } from '../components/Avatar';
import { StatBar } from '../components/StatBar';
import { TitleBadge } from '../components/TitleBadge';
import { careerStage } from '../game/career';
import { leagueById } from '../game/leagues';
import { useSession } from '../session/SessionContext';
import { useUi } from '../state/UiContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function LockerRoomScreen() {
  const { world, retire, deleteAccount, logout, error } = useSession();
  const uiActions = useUi();
  const me = world?.me;
  const [confirm, setConfirm] = useState<null | 'retire' | 'delete'>(null);
  const [password, setPassword] = useState('');
  if (!me) return null;
  const mates = (world?.players ?? []).filter((player) => player.leagueId === me.leagueId && player.id !== me.id);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <Text style={ui.header}>Locker Room</Text>
      <Pressable style={[ui.card, styles.hero]} onPress={() => uiActions.openProfile(me.id)}>
        <Avatar ringName={me.ringName} alignment={me.alignment} look={me.look} />
        <View style={styles.identity}>
          <View style={styles.row}>
            <Text style={styles.name}>{me.ringName}</Text>
            {me.champion ? <TitleBadge /> : null}
          </View>
          <Text style={styles.nick}>{me.nickname}</Text>
          <AlignmentBadge alignment={me.alignment} />
          <Text style={styles.meta}>
            {me.wins}-{me.losses}-{me.draws} · Age {me.age} · {careerStage(me.age)} · {leagueById(me.leagueId).name}
          </Text>
          <Text style={styles.meta}>{me.fans.toLocaleString('en-US')} fans · {me.email}</Text>
        </View>
      </Pressable>
      {me.ban ? <Text style={styles.ban}>{me.ban.message}</Text> : null}
      <View style={ui.card}>
        <StatBar label="Power" value={me.stats.power} />
        <StatBar label="Agility" value={me.stats.agility} />
        <StatBar label="Technique" value={me.stats.technique} />
        <StatBar label="Mic Skill" value={me.stats.micSkill} />
      </View>
      <Text style={[ui.label, styles.section]}>{leagueById(me.leagueId).name}</Text>
      {mates.length === 0 ? <Text style={styles.meta}>Waiting for players.</Text> : null}
      {mates.map((mate) => (
        <Pressable key={mate.id} style={[ui.card, styles.mate]} onPress={() => uiActions.openProfile(mate.id)}>
          <View style={styles.row}>
            <Text style={styles.mateName}>{mate.ringName}</Text>
            {mate.champion ? <TitleBadge size={14} /> : null}
            <AlignmentBadge alignment={mate.alignment} />
          </View>
          <Text style={styles.meta}>
            {mate.online ? 'Online' : 'Offline'} · {mate.fans.toLocaleString('en-US')} fans · Elo {mate.elo}
          </Text>
        </Pressable>
      ))}
      {(world?.news ?? []).slice(-4).map((line) => (
        <Text key={line} style={styles.news}>{line}</Text>
      ))}
      {error ? <Text style={styles.ban}>{error}</Text> : null}
      {confirm === 'delete' ? (
        <View>
          <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.secondary} style={styles.input} />
          <Pressable onPress={() => void deleteAccount(password)}>
            <Text style={styles.danger}>Delete account</Text>
          </Pressable>
        </View>
      ) : null}
      <Pressable onPress={() => (confirm === 'retire' ? void retire() : setConfirm('retire'))}>
        <Text style={styles.link}>{confirm === 'retire' ? 'Confirm retire' : 'Retire wrestler'}</Text>
      </Pressable>
      <Pressable onPress={() => setConfirm('delete')}>
        <Text style={styles.link}>Delete account</Text>
      </Pressable>
      <Pressable onPress={logout}>
        <Text style={styles.link}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 10 },
  hero: { flexDirection: 'row', gap: 12 },
  identity: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  nick: { color: colors.secondary },
  meta: { color: colors.secondary, marginTop: 4 },
  mate: { gap: 4 },
  mateName: { color: colors.text, fontWeight: '800' },
  section: { marginTop: 8 },
  news: { color: colors.secondary },
  ban: { color: colors.heel, fontWeight: '700' },
  link: { color: colors.gold, fontWeight: '700', marginTop: 6 },
  danger: { color: colors.heel, fontWeight: '800', marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
});
