import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AlignmentBadge } from '../components/AlignmentBadge';
import { TitleBadge } from '../components/TitleBadge';
import { PROMO_MAX, TALK_MAX, type FlexKind } from '../../shared/protocol';
import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const FLEXES: { kind: FlexKind; label: string }[] = [
  { kind: 'record', label: 'Record' },
  { kind: 'fans', label: 'Fans' },
  { kind: 'elo', label: 'Elo' },
  { kind: 'title', label: 'Title' },
  { kind: 'win', label: 'Last win' },
];

export function BackstageScreen() {
  const session = useSession();
  const { world, talk, flex, promo, react, report, deletePost, loadFlags, lift, clearFlags, error, flags } = session;
  const me = world?.me;
  const [text, setText] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  useEffect(() => {
    if (me?.isAdmin) void loadFlags();
  }, [me?.isAdmin]);
  if (!me || !world) return null;
  const others = world.players.filter((player) => player.id !== me.id);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <Text style={ui.header}>Backstage</Text>
      <Text style={styles.sub}>Talk, flex a real stat, or cut a promo. One cheer or boo each, and it sticks.</Text>
      {me.ban ? <Text style={styles.ban}>{me.ban.message}</Text> : null}
      {error ? <Text style={styles.ban}>{error}</Text> : null}
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        maxLength={PROMO_MAX}
        placeholder={`Talk (${TALK_MAX}) or a promo (${PROMO_MAX})`}
        placeholderTextColor={colors.secondary}
        style={[ui.card, styles.input]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.targets}>
        <Pressable onPress={() => setTargetId(null)} style={[styles.chip, !targetId && styles.chipOn]}>
          <Text style={styles.chipText}>No target</Text>
        </Pressable>
        {others.map((player) => (
          <Pressable key={player.id} onPress={() => setTargetId(player.id)} style={[styles.chip, targetId === player.id && styles.chipOn]}>
            <Text style={styles.chipText}>{player.ringName}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.actions}>
        <Pressable style={styles.button} onPress={() => void talk(text).then((ok) => ok && setText(''))}>
          <Text style={styles.buttonText}>Talk</Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => void promo(text, targetId).then((ok) => ok && setText(''))}>
          <Text style={styles.buttonText}>Cut promo</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        {FLEXES.map((item) => (
          <Pressable key={item.kind} style={styles.chip} onPress={() => void flex(item.kind)}>
            <Text style={styles.chipText}>Flex {item.label}</Text>
          </Pressable>
        ))}
      </View>
      {world.feed.map((post) => (
        <View key={post.id} style={[ui.card, styles.post]}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{post.authorName}</Text>
            <AlignmentBadge alignment={post.alignment} />
            {post.champion ? <TitleBadge size={14} /> : null}
          </View>
          {post.kind === 'flex' ? <Text style={styles.kicker}>{post.flexLabel}</Text> : null}
          <Text style={styles.body}>{post.kind === 'flex' ? post.flexDetail : post.body}</Text>
          {post.targetName ? <Text style={styles.sub}>Aimed at {post.targetName}</Text> : null}
          {post.kind === 'promo' ? (
            <View style={styles.actions}>
              <Text style={styles.sub}>Cheers {post.cheers} · Boos {post.boos}</Text>
              {post.authorId !== me.id ? (
                <>
                  <Pressable onPress={() => void react(post.id, 'cheer')}><Text style={styles.link}>Cheer</Text></Pressable>
                  <Pressable onPress={() => void react(post.id, 'boo')}><Text style={styles.link}>Boo</Text></Pressable>
                </>
              ) : null}
            </View>
          ) : null}
          <View style={styles.actions}>
            <Pressable onPress={() => void report(post.id)}><Text style={styles.link}>Report</Text></Pressable>
            {me.isAdmin ? <Pressable onPress={() => void deletePost(post.id)}><Text style={styles.link}>Delete</Text></Pressable> : null}
          </View>
        </View>
      ))}
      {me.isAdmin ? (
        <View style={styles.flags}>
          <Text style={ui.header}>Flags</Text>
          {flags.map((flag) => (
            <View key={flag.id} style={[ui.card, styles.post]}>
              <Text style={styles.name}>{flag.username}</Text>
              <Text style={styles.sub}>Warning {flag.warning} · {flag.banMinutes} min · {flag.active ? 'banned' : 'expired'}</Text>
              <Text style={styles.body}>{flag.surface}: {flag.sample}</Text>
              {flag.accountId ? (
                <View style={styles.actions}>
                  <Pressable onPress={() => void lift(flag.accountId)}><Text style={styles.link}>Lift ban</Text></Pressable>
                  <Pressable onPress={() => void clearFlags(flag.accountId)}><Text style={styles.link}>Clear flags</Text></Pressable>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 8 },
  sub: { color: colors.secondary },
  ban: { color: colors.heel, fontWeight: '700' },
  input: { color: colors.text, minHeight: 72 },
  targets: { gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  button: { backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  buttonText: { color: colors.background, fontWeight: '800' },
  chip: { borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { borderColor: colors.gold },
  chipText: { color: colors.text, fontWeight: '700' },
  post: { gap: 4 },
  nameRow: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  name: { color: colors.text, fontWeight: '800' },
  kicker: { color: colors.gold, fontWeight: '700' },
  body: { color: colors.text, lineHeight: 20 },
  link: { color: colors.gold, fontWeight: '800' },
  flags: { marginTop: 12, gap: 8 },
});
