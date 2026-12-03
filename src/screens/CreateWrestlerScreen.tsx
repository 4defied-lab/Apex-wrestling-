import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../components/Avatar';
import {
  ATTIRE_OPTIONS,
  AVATAR_PRESETS,
  CUSTOM_MOVE,
  FINISHER_MOVES,
  LOOK_COLORS,
  SIGNATURE_MOVES,
  AGE_MAX_CREATE,
  AGE_MIN,
  STAT_BUDGET,
  STAT_MAX,
  STAT_MIN,
  adjustStat,
  novaDraft,
  pointsRemaining,
  toWrestler,
  validateDraft,
  type WrestlerDraft,
} from '../game/creation';
import type { Strategy } from '../engine/matchEngine';
import { usePlayer } from '../state/PlayerContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STEPS = ['Name', 'Side', 'Look', 'Stats', 'Moves', 'Review'] as const;

const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'aggressive_brawl', label: 'Aggressive Brawl' },
  { id: 'technical_counter', label: 'Technical Counter' },
  { id: 'high_risk_flyer', label: 'High-Risk Flyer' },
];

export function CreateWrestlerScreen({ onDone, allowCancel }: { onDone: () => void; allowCancel: boolean }) {
  const { state, dispatch } = usePlayer();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<WrestlerDraft>(() => ({
    ...novaDraft(),
    age: Math.max(AGE_MIN, state.playerAge || AGE_MIN),
  }));
  const [errors, setErrors] = useState<string[]>([]);

  function patch(partial: Partial<WrestlerDraft>) {
    setDraft((current) => ({ ...current, ...partial }));
    setErrors([]);
  }

  function usePreset() {
    setDraft(novaDraft());
    setErrors([]);
    setStep(STEPS.length - 1);
  }

  function next() {
    const gate = validateDraft(draft);
    if (step < STEPS.length - 1) {
      const early = errorsForStep(draft, step);
      if (early.length > 0) {
        setErrors(early);
        return;
      }
      setStep((value) => value + 1);
      return;
    }
    if (!gate.ok) {
      setErrors(gate.errors);
      return;
    }
    dispatch({
      type: 'createWrestler',
      wrestler: toWrestler(gate, state.wrestler.id),
      look: gate.look,
      age: gate.age,
      newsId: `debut-${gate.ringName}`,
    });
    onDone();
  }

  const remaining = pointsRemaining(draft.stats);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.kicker}>
          {STEPS[step]} · {step + 1}/{STEPS.length}
        </Text>
        <Text style={ui.header}>{allowCancel ? 'Recast' : 'Create your wrestler'}</Text>
        {step === 0 ? (
          <View style={styles.block}>
            <Field label="Ring name" value={draft.ringName} onChangeText={(ringName) => patch({ ringName })} />
            <Field label="Nickname" value={draft.nickname} onChangeText={(nickname) => patch({ nickname })} />
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Age</Text>
              <Pressable style={styles.stepper} onPress={() => patch({ age: Math.max(AGE_MIN, draft.age - 1) })}>
                <Text style={styles.stepperText}>−</Text>
              </Pressable>
              <Text style={styles.statValue}>{draft.age}</Text>
              <Pressable
                style={styles.stepper}
                onPress={() => patch({ age: Math.min(Math.max(AGE_MAX_CREATE, state.playerAge), draft.age + 1) })}
              >
                <Text style={styles.stepperText}>+</Text>
              </Pressable>
            </View>
            <Text style={styles.budget}>Eighteen is the youngest a wrestler can be booked.</Text>
            <Pressable style={styles.preset} onPress={usePreset}>
              <Text style={styles.presetText}>Use Nova Quell preset</Text>
            </Pressable>
          </View>
        ) : null}
        {step === 1 ? (
          <View style={styles.row}>
            <Choice label="Face" active={draft.alignment === 'face'} color={colors.face} onPress={() => patch({ alignment: 'face' })} />
            <Choice label="Heel" active={draft.alignment === 'heel'} color={colors.heel} onPress={() => patch({ alignment: 'heel' })} />
          </View>
        ) : null}
        {step === 2 ? (
          <View style={styles.block}>
            <Avatar ringName={draft.ringName || 'NQ'} alignment={draft.alignment} look={draft.look} size={96} />
            <Text style={ui.label}>Illustrated preset</Text>
            <View style={styles.row}>
              {AVATAR_PRESETS.map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => patch({ look: { ...draft.look, preset } })}
                  style={[styles.chip, draft.look.preset === preset && styles.chipOn]}
                >
                  <Text style={styles.chipText}>{preset}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={ui.label}>Colour</Text>
            <View style={styles.row}>
              {LOOK_COLORS.map((primary) => (
                <Pressable
                  key={primary}
                  onPress={() => patch({ look: { ...draft.look, primary } })}
                  style={[styles.swatch, { backgroundColor: primary }, draft.look.primary === primary && styles.swatchOn]}
                />
              ))}
            </View>
            <Text style={ui.label}>Attire</Text>
            <View style={styles.row}>
              {ATTIRE_OPTIONS.map((attire) => (
                <Pressable
                  key={attire}
                  onPress={() => patch({ look: { ...draft.look, attire } })}
                  style={[styles.chip, draft.look.attire === attire && styles.chipOn]}
                >
                  <Text style={styles.chipText}>{attire}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {step === 3 ? (
          <View style={styles.block}>
            <Text style={styles.budget}>
              {remaining} points left of {STAT_BUDGET}. Each stat {STAT_MIN}–{STAT_MAX}.
            </Text>
            {([
              ['power', 'Power'],
              ['agility', 'Agility'],
              ['technique', 'Technique'],
              ['micSkill', 'Mic Skill'],
            ] as const).map(([key, label]) => (
              <View key={key} style={styles.statRow}>
                <Text style={styles.statLabel}>{label}</Text>
                <Pressable style={styles.stepper} onPress={() => {
                  const next = adjustStat(draft.stats, key, -1);
                  if (next) patch({ stats: next });
                }}>
                  <Text style={styles.stepperText}>−</Text>
                </Pressable>
                <Text style={styles.statValue}>{draft.stats[key]}</Text>
                <Pressable style={styles.stepper} onPress={() => {
                  const next = adjustStat(draft.stats, key, 1);
                  if (next) patch({ stats: next });
                }}>
                  <Text style={styles.stepperText}>+</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {step === 4 ? (
          <View style={styles.block}>
            <Text style={ui.label}>Signature</Text>
            <MovePicker
              options={SIGNATURE_MOVES}
              choice={draft.signatureChoice}
              custom={draft.customSignature}
              onChoice={(signatureChoice) => patch({ signatureChoice })}
              onCustom={(customSignature) => patch({ customSignature })}
            />
            <Text style={[ui.label, styles.gap]}>Finisher</Text>
            <MovePicker
              options={FINISHER_MOVES}
              choice={draft.finisherChoice}
              custom={draft.customFinisher}
              onChoice={(finisherChoice) => patch({ finisherChoice })}
              onCustom={(customFinisher) => patch({ customFinisher })}
            />
            <Text style={[ui.label, styles.gap]}>Default strategy</Text>
            {STRATEGIES.map((option) => (
              <Pressable
                key={option.id}
                onPress={() => patch({ strategy: option.id })}
                style={[styles.chip, styles.wide, draft.strategy === option.id && styles.chipOn]}
              >
                <Text style={styles.chipText}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {step === 5 ? (
          <View style={[ui.card, styles.block]}>
            <Avatar ringName={draft.ringName || 'NQ'} alignment={draft.alignment} look={draft.look} />
            <Text style={styles.reviewName}>{draft.ringName}</Text>
            <Text style={styles.reviewNick}>{draft.nickname}</Text>
            <Text style={styles.reviewLine}>
              {draft.alignment === 'face' ? 'Face' : 'Heel'} · age {draft.age} · {draft.stats.power}/{draft.stats.agility}/{draft.stats.technique}/{draft.stats.micSkill}
            </Text>
            <Text style={styles.reviewLine}>
              {draft.signatureChoice === CUSTOM_MOVE ? draft.customSignature : draft.signatureChoice}
              {'  →  '}
              {draft.finisherChoice === CUSTOM_MOVE ? draft.customFinisher : draft.finisherChoice}
            </Text>
          </View>
        ) : null}
        {errors.map((error) => (
          <Text key={error} style={styles.error}>
            {error}
          </Text>
        ))}
        <View style={styles.nav}>
          {step > 0 ? (
            <Pressable style={styles.back} onPress={() => setStep((value) => value - 1)}>
              <Text style={styles.backText}>Back</Text>
            </Pressable>
          ) : allowCancel ? (
            <Pressable style={styles.back} onPress={onDone}>
              <Text style={styles.backText}>Cancel</Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Pressable style={styles.next} onPress={next}>
            <Text style={styles.nextText}>{step === STEPS.length - 1 ? 'Enter the locker room' : 'Next'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function errorsForStep(draft: WrestlerDraft, step: number): string[] {
  if (step === 0) {
    const result = validateDraft({ ...draft, stats: novaDraft().stats, signatureChoice: 'Verse Breaker', finisherChoice: 'Last Line' });
    if (result.ok) return [];
    return result.errors.filter(
      (error) => error.includes('name') || error.includes('Nickname') || error.includes('Ring') || error.includes('age'),
    );
  }
  if (step === 3 && pointsRemaining(draft.stats) !== 0) {
    return [`Spend the full ${STAT_BUDGET} stat points.`];
  }
  return [];
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={ui.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} style={styles.input} placeholderTextColor={colors.secondary} />
    </View>
  );
}

function Choice({ label, active, color, onPress }: { label: string; active: boolean; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.choice, { borderColor: active ? color : colors.cardBorder, backgroundColor: active ? color : colors.card }]}>
      <Text style={styles.choiceText}>{label}</Text>
    </Pressable>
  );
}

function MovePicker({
  options,
  choice,
  custom,
  onChoice,
  onCustom,
}: {
  options: readonly string[];
  choice: string;
  custom: string;
  onChoice: (choice: string) => void;
  onCustom: (custom: string) => void;
}) {
  return (
    <View style={styles.row}>
      {options.map((option) => (
        <Pressable key={option} onPress={() => onChoice(option)} style={[styles.chip, choice === option && styles.chipOn]}>
          <Text style={styles.chipText}>{option}</Text>
        </Pressable>
      ))}
      <Pressable onPress={() => onChoice(CUSTOM_MOVE)} style={[styles.chip, choice === CUSTOM_MOVE && styles.chipOn]}>
        <Text style={styles.chipText}>Write your own</Text>
      </Pressable>
      {choice === CUSTOM_MOVE ? (
        <TextInput value={custom} onChangeText={onCustom} placeholder="Original move name" placeholderTextColor={colors.secondary} style={[styles.input, styles.wide]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 32 },
  kicker: { color: colors.gold, fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  block: { marginTop: 16, gap: 10 },
  field: { marginTop: 12 },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  preset: { marginTop: 16, alignSelf: 'flex-start' },
  presetText: { color: colors.gold, fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  choice: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 18, alignItems: 'center' },
  choiceText: { color: colors.text, fontWeight: '800', fontSize: 18 },
  chip: { borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { borderColor: colors.gold },
  chipText: { color: colors.text, fontWeight: '700' },
  wide: { width: '100%' },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.text },
  budget: { color: colors.secondary, marginBottom: 8 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  statLabel: { color: colors.text, width: 96, fontWeight: '700', textTransform: 'capitalize' },
  statValue: { color: colors.gold, width: 32, textAlign: 'center', fontWeight: '800' },
  stepper: { backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.cardBorder, paddingHorizontal: 12, paddingVertical: 6 },
  stepperText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  gap: { marginTop: 12 },
  reviewName: { color: colors.text, fontSize: 24, fontWeight: '800', marginTop: 8 },
  reviewNick: { color: colors.secondary },
  reviewLine: { color: colors.text, marginTop: 6 },
  error: { color: colors.heel, marginTop: 8 },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 },
  back: { paddingVertical: 12, paddingRight: 12 },
  backText: { color: colors.secondary, fontWeight: '700' },
  next: { backgroundColor: colors.gold, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  nextText: { color: colors.background, fontWeight: '800' },
});
