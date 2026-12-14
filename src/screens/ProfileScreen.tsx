import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlignmentBadge } from '../components/AlignmentBadge';
import { Avatar } from '../components/Avatar';
import { StatBar } from '../components/StatBar';
import { TitleBadge } from '../components/TitleBadge';
import { stageNote } from '../game/career';
import { leagueById } from '../game/leagues';
import { MIN_STAKE } from '../../shared/protocol';
import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function ProfileScreen({ wrestlerId, onClose }: { wrestlerId: string; onClose: () => void }) {
  const { world, vote, challenge, error } = useSession();
  const me = world?.me;
  const profile = [...(world?.players ?? []), ...(world?.hall ?? []), ...(me ? [me] : [])].find((player) => player.id === wrestlerId);
  if (!profile || !me) {
    return (
      <View style={styles.fill}>
        <Pressable onPress={onClose}><Text style={styles.back}>Back</Text></Pressable>
        <Text style={styles.missing}>That wrestler is not on the card.</Text>
      </View>
    );
  }
  const belts = (world?.titles ?? []).filter((title) => title.holderId === profile.id);
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Pressable onPress={onClose}><Text style={styles.back}>Back</Text></Pressable>
      <View style={[ui.card, styles.hero]}>
        <Avatar ringName={profile.ringName} alignment={profile.alignment} look={profile.look} size={84} />
        <View style={styles.identity}>
          <View style={styles.row}>
            <Text style={styles.name}>{profile.ringName}</Text>
            {profile.champion ? <TitleBadge /> : null}
          </View>
          <Text style={styles.nick}>{profile.nickname}</Text>
          <AlignmentBadge alignment={profile.alignment} />
          <Text style={styles.meta}>{leagueById(profile.leagueId).name} · Age {profile.age}</Text>
          <Text style={styles.meta}>{stageNote(profile.age)}</Text>
        </View>
      </View>
      {me.isAdmin && profile.faceVotes !== undefined ? (
        <Text style={styles.admin}>Admin tally · Face {profile.faceVotes} · Heel {profile.heelVotes}</Text>
      ) : null}
      <View style={styles.facts}>
        <Fact label="Record" value={`${profile.wins}-${profile.losses}-${profile.draws}`} />
        <Fact label="Elo" value={String(profile.elo)} />
        <Fact label="Fans" value={profile.fans.toLocaleString('en-US')} />
      </View>
      <View style={ui.card}>
        <StatBar label="Power" value={profile.stats.power} />
        <StatBar label="Agility" value={profile.stats.agility} />
        <StatBar label="Technique" value={profile.stats.technique} />
        <StatBar label="Mic Skill" value={profile.stats.micSkill} />
      </View>
      <Text style={styles.meta}>{profile.signatureMove} · {profile.finisher}</Text>
      <Text style={[ui.label, styles.section]}>Titles</Text>
      {belts.length === 0 ? <Text style={styles.meta}>None on the shelf.</Text> : belts.map((belt) => <Text key={belt.id} style={styles.name}>{belt.belt}</Text>)}
      {profile.votesLeft !== null ? (
        <View style={styles.row}>
          <Pressable style={styles.vote} onPress={() => void vote(profile.id, 'face')} disabled={profile.votesLeft === 0}>
            <Text style={styles.voteText}>Face · {profile.votesLeft} left</Text>
          </Pressable>
          <Pressable style={styles.vote} onPress={() => void vote(profile.id, 'heel')} disabled={profile.votesLeft === 0}>
            <Text style={styles.voteText}>Heel · {profile.votesLeft} left</Text>
          </Pressable>
        </View>
      ) : profile.id !== me.id ? (
        <Text style={styles.meta}>The crowd already called this one.</Text>
      ) : null}
      {profile.id !== me.id && profile.online ? (
        <Pressable style={styles.challenge} onPress={() => void challenge(profile.id, null, MIN_STAKE)}>
          <Text style={styles.challengeText}>Challenge · {MIN_STAKE} cash</Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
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
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  back: { color: colors.gold, fontWeight: '800' },
  missing: { color: colors.secondary, marginTop: 16 },
  hero: { flexDirection: 'row', gap: 12 },
  identity: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  nick: { color: colors.secondary },
  meta: { color: colors.secondary },
  admin: { color: colors.gold, fontWeight: '700' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1 },
  factValue: { color: colors.text, fontWeight: '800', fontSize: 18, marginTop: 4 },
  section: { marginTop: 4 },
  vote: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  voteText: { color: colors.text, fontWeight: '800' },
  challenge: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  challengeText: { color: colors.background, fontWeight: '800' },
  error: { color: colors.heel, fontWeight: '700' },
});
