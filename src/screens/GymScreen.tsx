import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { TRAIN_COST } from '../game/energy';
import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const DRILLS = [
  { stat: 'power', title: 'Weights', detail: 'Power' },
  { stat: 'agility', title: 'Cardio', detail: 'Agility' },
  { stat: 'technique', title: 'Sparring', detail: 'Technique' },
  { stat: 'micSkill', title: 'Promo Mirror', detail: 'Mic Skill' },
] as const;

export function GymScreen() {
  const { world, train, booth, error } = useSession();
  const me = world?.me;
  const [promo, setPromo] = useState('');
  const [note, setNote] = useState('Ten energy a session. The booth buff lasts one match.');
  if (!me) return null;
  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <Text style={ui.header}>The Gym</Text>
      <Text style={styles.note}>{error ?? note}</Text>
      <View style={styles.grid}>
        {DRILLS.map((drill) => (
          <Pressable
            key={drill.stat}
            style={[ui.card, styles.drill]}
            onPress={() => {
              void train(drill.stat).then((ok) => {
                if (ok) setNote(`${drill.title} is in the books.`);
              });
            }}
          >
            <Text style={styles.drillTitle}>{drill.title}</Text>
            <Text style={ui.label}>{drill.detail}</Text>
            <Text style={styles.cost}>{TRAIN_COST} energy</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[ui.label, styles.section]}>Daily promo booth</Text>
      <View style={ui.card}>
        <TextInput
          value={promo}
          onChangeText={setPromo}
          editable={me.boothOpen}
          multiline
          maxLength={280}
          placeholder={me.boothOpen ? 'Cut a promo. The crowd has not voted yet.' : 'The booth is dark until tomorrow.'}
          placeholderTextColor={colors.secondary}
          style={styles.input}
        />
        <Pressable
          style={[styles.submit, !me.boothOpen && styles.off]}
          onPress={() => {
            void booth(promo).then((ok) => {
              if (ok) {
                setPromo('');
                setNote('The booth kept that for your next match.');
              }
            });
          }}
        >
          <Text style={styles.submitText}>{me.boothOpen ? 'Send it' : 'Already cut today'}</Text>
        </Pressable>
        {me.promoBuff ? <Text style={styles.buff}>{me.promoBuff.label}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 28 },
  note: { color: colors.gold, marginVertical: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  drill: { flexBasis: '47%', flexGrow: 1, minHeight: 100 },
  drillTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  cost: { color: colors.secondary, marginTop: 8 },
  section: { marginTop: 18, marginBottom: 8 },
  input: { color: colors.text, minHeight: 80, textAlignVertical: 'top' },
  submit: { marginTop: 8, backgroundColor: colors.gold, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  off: { opacity: 0.45 },
  submitText: { color: colors.background, fontWeight: '800' },
  buff: { color: colors.gold, marginTop: 10, fontWeight: '700' },
});
