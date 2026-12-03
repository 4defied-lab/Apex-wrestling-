import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '../components/Avatar';
import { StatBar } from '../components/StatBar';
import { TitleBadge } from '../components/TitleBadge';
import { stageNote } from '../game/career';
import { profileFor } from '../game/people';
import { usePlayer } from '../state/PlayerContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function ProfileScreen({ wrestlerId, onClose }: { wrestlerId: string; onClose: () => void }) {
  const { state } = usePlayer();
  const profile = profileFor(state, wrestlerId);
  if (!profile) {
    return (
      <View style={styles.fill}>
        <Pressable onPress={onClose}>
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <Text style={styles.missing}>That wrestler is not on the card.</Text>
      </View>
    );
  }
  const alignmentColor = profile.alignment === 'face' ? colors.face : colors.heel;
  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={onClose}>
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <View style={[ui.card, styles.hero]}>
          <Avatar ringName={profile.ringName} alignment={profile.alignment} look={profile.look} size={96} />
          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{profile.ringName}</Text>
              {profile.champion ? <TitleBadge /> : null}
            </View>
            <Text style={styles.nick}>{profile.nickname}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: alignmentColor }]}>
                <Text style={styles.badgeText}>{profile.alignment === 'face' ? 'Face' : 'Heel'}</Text>
              </View>
              <Text style={styles.meta}>Age {profile.age}</Text>
            </View>
            <Text style={styles.stage}>{profile.stage}</Text>
            <Text style={styles.league}>{profile.leagueName}</Text>
          </View>
        </View>
        <Text style={styles.note}>{stageNote(profile.age)}</Text>
        <View style={styles.facts}>
          <Fact label="Record" value={`${profile.record.wins}-${profile.record.losses}-${profile.record.draws}`} />
          <Fact label="Elo" value={String(profile.elo)} />
          <Fact label="Fans" value={profile.fans.toLocaleString('en-US')} />
        </View>
        <View style={ui.card}>
          <StatBar label="Power" value={profile.stats.power} />
          <StatBar label="Agility" value={profile.stats.agility} />
          <StatBar label="Technique" value={profile.stats.technique} />
          <StatBar label="Mic Skill" value={profile.stats.micSkill} />
        </View>
        <View style={styles.moveRow}>
          <View style={[ui.card, styles.move]}>
            <Text style={ui.label}>Signature</Text>
            <Text style={styles.moveName}>{profile.signatureMove}</Text>
          </View>
          <View style={[ui.card, styles.move]}>
            <Text style={ui.label}>Finisher</Text>
            <Text style={styles.moveName}>{profile.finisher}</Text>
          </View>
        </View>
        <Text style={[ui.label, styles.section]}>Titles</Text>
        <Text style={styles.titles}>{profile.titles.length > 0 ? profile.titles.join(' · ') : 'None on the shelf.'}</Text>
      </ScrollView>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={[ui.card, styles.fact]}>
      <Text style={ui.label}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 28 },
  back: { color: colors.gold, fontWeight: '800', marginBottom: 10 },
  missing: { color: colors.secondary, padding: 16 },
  hero: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  identity: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: colors.text, fontSize: 24, fontWeight: '800', flexShrink: 1 },
  nick: { color: colors.secondary, marginTop: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  badge: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { color: colors.text, fontWeight: '800', fontSize: 12 },
  meta: { color: colors.text, fontWeight: '800' },
  stage: { color: colors.gold, marginTop: 6, fontWeight: '700' },
  league: { color: colors.secondary, marginTop: 2 },
  note: { color: colors.secondary, marginVertical: 10, lineHeight: 18 },
  facts: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  fact: { flex: 1 },
  factValue: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 4 },
  moveRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  move: { flex: 1 },
  moveName: { color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 6 },
  section: { marginTop: 16, marginBottom: 6 },
  titles: { color: colors.text, fontSize: 16 },
});
