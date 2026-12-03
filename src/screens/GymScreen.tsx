import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { TRAIN_COST, applyEnergyRegen } from '../game/energy';
import { evaluatePromo } from '../game/promo';
import { localDay } from '../game/time';
import { usePlayer } from '../state/PlayerContext';
import type { StatKey } from '../state/types';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const DRILLS: { stat: StatKey; title: string; detail: string; lines: string[] }[] = [
  {
    stat: 'power',
    title: 'Weights',
    detail: 'Power',
    lines: [
      'The bar stays down. Your shoulders do not.',
      'Heavy iron. Heavier hands.',
      'That last rep had a grudge in it.',
    ],
  },
  {
    stat: 'agility',
    title: 'Cardio',
    detail: 'Agility',
    lines: [
      'Lungs burning. Feet getting meaner.',
      'You cut the ring in half that time.',
      'Coach clocks the sprint and just nods.',
    ],
  },
  {
    stat: 'technique',
    title: 'Sparring',
    detail: 'Technique',
    lines: [
      'You chain two counters and the room goes quiet.',
      'Wrist control. Then the mat.',
      'They swing. You are already gone.',
    ],
  },
  {
    stat: 'micSkill',
    title: 'Promo Mirror',
    detail: 'Mic Skill',
    lines: [
      'The mirror buys it. The building might too.',
      'You find the pause that makes a line land.',
      'Say it again. Mean it this time.',
    ],
  },
];

export function GymScreen() {
  const { state, dispatch } = usePlayer();
  const [note, setNote] = useState('Tap a station. Ten energy a session.');
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState(false);
  const today = localDay(new Date());
  const usedToday = state.lastPromoDay === today;

  function train(stat: StatKey, lines: string[]) {
    const now = Date.now();
    const before = state.wrestler.stats[stat];
    const ready = applyEnergyRegen(state.energy, state.energyUpdatedAt, now);
    if (before >= 100) {
      setNote('That attribute is already at the ceiling.');
      return;
    }
    if (ready.energy < TRAIN_COST) {
      dispatch({ type: 'syncEnergy', now });
      setNote('Not enough energy. A session costs 10.');
      return;
    }
    dispatch({ type: 'train', stat, now });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    setNote(lines[(before + 1) % lines.length] ?? lines[0]);
  }

  async function submitPromo() {
    const text = promo.trim();
    if (!text || usedToday || busy) return;
    setBusy(true);
    try {
      const evaluation = await evaluatePromo({
        text,
        alignment: state.wrestler.alignment,
        micSkill: state.wrestler.stats.micSkill,
      });
      dispatch({
        type: 'submitPromo',
        day: today,
        promo: {
          buffs: evaluation.buffs,
          label: evaluation.label,
          cheers: evaluation.cheers,
          boos: evaluation.boos,
        },
      });
      setNote(evaluation.reaction);
      setPromo('');
    } finally {
      setBusy(false);
    }
  }

  const buff = state.promoBuff;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <Text style={ui.header}>The Gym</Text>
      <Text style={styles.note}>{note}</Text>
      <View style={styles.grid}>
        {DRILLS.map((drill) => (
          <Pressable key={drill.stat} style={[ui.card, styles.drill]} onPress={() => train(drill.stat, drill.lines)}>
            <Text style={styles.drillTitle}>{drill.title}</Text>
            <Text style={ui.label}>{drill.detail}</Text>
            <Text style={styles.cost}>{TRAIN_COST} energy</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[ui.label, styles.section]}>Daily Promo Booth</Text>
      <View style={ui.card}>
        <TextInput
          value={promo}
          onChangeText={setPromo}
          editable={!usedToday}
          multiline
          maxLength={280}
          placeholder={usedToday ? 'The booth is dark until tomorrow.' : 'Cut a promo. 280 characters.'}
          placeholderTextColor={colors.secondary}
          style={styles.input}
        />
        <Text style={styles.counter}>{promo.length}/280</Text>
        <Pressable
          style={[styles.submit, (usedToday || promo.trim().length === 0 || busy) && styles.submitOff]}
          onPress={() => void submitPromo()}
        >
          <Text style={styles.submitText}>{usedToday ? 'Already cut today' : 'Send it to the crowd'}</Text>
        </Pressable>
        {buff ? (
          <View style={styles.result}>
            <Text style={styles.buff}>{buff.label}</Text>
            <Text style={ui.label}>Next match</Text>
            <View style={styles.meter}>
              <View style={[styles.cheers, { flex: buff.cheers }]} />
              <View style={[styles.boos, { flex: Math.max(1, buff.boos) }]} />
            </View>
            <View style={styles.meterLabels}>
              <Text style={styles.cheerLabel}>Cheers {buff.cheers}</Text>
              <Text style={styles.booLabel}>Boos {buff.boos}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 28,
  },
  note: {
    color: colors.gold,
    marginTop: 8,
    marginBottom: 12,
    fontSize: 15,
    lineHeight: 21,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  drill: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 110,
  },
  drillTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  cost: {
    color: colors.secondary,
    marginTop: 10,
  },
  section: {
    marginTop: 20,
    marginBottom: 8,
  },
  input: {
    minHeight: 96,
    color: colors.text,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  counter: {
    color: colors.secondary,
    textAlign: 'right',
    fontSize: 12,
  },
  submit: {
    marginTop: 10,
    backgroundColor: colors.gold,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitOff: {
    opacity: 0.45,
  },
  submitText: {
    color: colors.background,
    fontWeight: '800',
  },
  result: {
    marginTop: 14,
  },
  buff: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
    marginBottom: 4,
  },
  meter: {
    flexDirection: 'row',
    height: 14,
    borderRadius: 99,
    overflow: 'hidden',
    marginTop: 8,
  },
  cheers: {
    backgroundColor: colors.face,
  },
  boos: {
    backgroundColor: colors.heel,
  },
  meterLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  cheerLabel: {
    color: colors.face,
    fontWeight: '700',
    fontSize: 12,
  },
  booLabel: {
    color: colors.heel,
    fontWeight: '700',
    fontSize: 12,
  },
});
