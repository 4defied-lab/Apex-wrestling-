import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../components/Avatar';
import {
  AGE_MAX_CREATE,
  AGE_MIN,
  ATTIRE_OPTIONS,
  AVATAR_PRESETS,
  CUSTOM_MOVE,
  FINISHER_MOVES,
  LOOK_COLORS,
  SIGNATURE_MOVES,
  STAT_BUDGET,
  STAT_MAX,
  STAT_MIN,
  adjustStat,
  novaDraft,
  pointsRemaining,
  validateDraft,
  type WrestlerDraft,
} from '../game/creation';
import { GM_RESERVED, isReservedGmName } from '../game/names';
import type { Strategy } from '../engine/matchEngine';
import { useSession } from '../session/SessionContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STEPS = ['Name', 'Look', 'Stats', 'Moves', 'Review'] as const;
const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'aggressive_brawl', label: 'Aggressive Brawl' },
  { id: 'technical_counter', label: 'Technical Counter' },
  { id: 'high_risk_flyer', label: 'High-Risk Flyer' },
];

export function CreateWrestlerScreen({ onDone }: { onDone: () => void; allowCancel: boolean }) {
  const session = useSession();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<WrestlerDraft>(() => novaDraft());
  const [errors, setErrors] = useState<string[]>([]);

  function patch(partial: Partial<WrestlerDraft>) {
    setDraft((current) => ({ ...current, ...partial }));
    setErrors([]);
  }

  function nameBlocked(): boolean {
    if (step === 0) return isReservedGmName(draft.ringName) || isReservedGmName(draft.nickname);
    if (step === 3) {
      return (
        (draft.signatureChoice === CUSTOM_MOVE && isReservedGmName(draft.customSignature)) ||
        (draft.finisherChoice === CUSTOM_MOVE && isReservedGmName(draft.customFinisher))
      );
    }
    return false;
  }

  async function next() {
    if (nameBlocked()) {
      setErrors([GM_RESERVED]);
      return;
    }
    if (step < STEPS.length - 1) {
      setStep((value) => value + 1);
      return;
    }
    const gate = validateDraft(draft);
    if (!gate.ok) {
      setErrors(gate.errors);
      return;
    }
    const ok = await session.createWrestler(draft);
    if (ok) onDone();
  }

  const remaining = pointsRemaining(draft.stats);
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.kicker}>{STEPS[step]} · the crowd picks Face or Heel</Text>
        <Text style={ui.header}>Create your wrestler</Text>
        {step === 0 ? (
          <View style={styles.block}>
            <Field label="Ring name" value={draft.ringName} onChangeText={(ringName) => patch({ ringName })} />
            <Field label="Nickname" value={draft.nickname} onChangeText={(nickname) => patch({ nickname })} />
            {isReservedGmName(draft.ringName) || isReservedGmName(draft.nickname) ? <Text style={styles.error}>{GM_RESERVED}</Text> : null}
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Age</Text>
              <Pressable style={styles.stepper} onPress={() => patch({ age: Math.max(AGE_MIN, draft.age - 1) })}><Text style={styles.stepperText}>−</Text></Pressable>
              <Text style={styles.statValue}>{draft.age}</Text>
              <Pressable style={styles.stepper} onPress={() => patch({ age: Math.min(AGE_MAX_CREATE, draft.age + 1) })}><Text style={styles.stepperText}>+</Text></Pressable>
            </View>
            <Pressable onPress={() => { setDraft(novaDraft()); setStep(STEPS.length - 1); }}>
              <Text style={styles.link}>Use Nova Quell preset</Text>
            </Pressable>
          </View>
        ) : null}
        {step === 1 ? (
          <View style={styles.block}>
            <Avatar ringName={draft.ringName || 'NQ'} alignment="neutral" look={draft.look} size={96} />
            <View style={styles.row}>
              {AVATAR_PRESETS.map((preset) => (
                <Pressable key={preset} onPress={() => patch({ look: { ...draft.look, preset } })} style={[styles.chip, draft.look.preset === preset && styles.chipOn]}>
                  <Text style={styles.chipText}>{preset}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.row}>
              {LOOK_COLORS.map((primary) => (
                <Pressable key={primary} onPress={() => patch({ look: { ...draft.look, primary } })} style={[styles.swatch, { backgroundColor: primary }, draft.look.primary === primary && styles.swatchOn]} />
              ))}
            </View>
            <View style={styles.row}>
              {ATTIRE_OPTIONS.map((attire) => (
                <Pressable key={attire} onPress={() => patch({ look: { ...draft.look, attire } })} style={[styles.chip, draft.look.attire === attire && styles.chipOn]}>
                  <Text style={styles.chipText}>{attire}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {step === 2 ? (
          <View style={styles.block}>
            <Text style={styles.meta}>{remaining} points left of {STAT_BUDGET}. Each stat {STAT_MIN}–{STAT_MAX}.</Text>
            {(['power', 'agility', 'technique', 'micSkill'] as const).map((key) => (
              <View key={key} style={styles.statRow}>
                <Text style={styles.statLabel}>{key === 'micSkill' ? 'Mic' : key}</Text>
                <Pressable style={styles.stepper} onPress={() => { const nextStat = adjustStat(draft.stats, key, -1); if (nextStat) patch({ stats: nextStat }); }}><Text style={styles.stepperText}>−</Text></Pressable>
                <Text style={styles.statValue}>{draft.stats[key]}</Text>
                <Pressable style={styles.stepper} onPress={() => { const nextStat = adjustStat(draft.stats, key, 1); if (nextStat) patch({ stats: nextStat }); }}><Text style={styles.stepperText}>+</Text></Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {step === 3 ? (
          <View style={styles.block}>
            <MovePicker label="Signature" options={SIGNATURE_MOVES} choice={draft.signatureChoice} custom={draft.customSignature} onChoice={(signatureChoice) => patch({ signatureChoice })} onCustom={(customSignature) => patch({ customSignature })} />
            <MovePicker label="Finisher" options={FINISHER_MOVES} choice={draft.finisherChoice} custom={draft.customFinisher} onChoice={(finisherChoice) => patch({ finisherChoice })} onCustom={(customFinisher) => patch({ customFinisher })} />
            {nameBlocked() ? <Text style={styles.error}>{GM_RESERVED}</Text> : null}
            {STRATEGIES.map((option) => (
              <Pressable key={option.id} onPress={() => patch({ strategy: option.id })} style={[styles.chip, draft.strategy === option.id && styles.chipOn]}>
                <Text style={styles.chipText}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {step === 4 ? (
          <View style={[ui.card, styles.block]}>
            <Text style={styles.review}>{draft.ringName}</Text>
            <Text style={styles.meta}>{draft.nickname}</Text>
            <Text style={styles.meta}>Neutral · age {draft.age} · {draft.stats.power}/{draft.stats.agility}/{draft.stats.technique}/{draft.stats.micSkill}</Text>
          </View>
        ) : null}
        {errors.map((item) => <Text key={item} style={styles.error}>{item}</Text>)}
        {session.error ? <Text style={styles.error}>{session.error}</Text> : null}
        <View style={styles.nav}>
          {step > 0 ? <Pressable onPress={() => setStep((value) => value - 1)}><Text style={styles.meta}>Back</Text></Pressable> : <View />}
          <Pressable style={styles.next} onPress={() => void next()}>
            <Text style={styles.nextText}>{step === STEPS.length - 1 ? 'Enter the locker room' : 'Next'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) {
  return (
    <View>
      <Text style={ui.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} style={styles.input} placeholderTextColor={colors.secondary} />
    </View>
  );
}

function MovePicker({
  label,
  options,
  choice,
  custom,
  onChoice,
  onCustom,
}: {
  label: string;
  options: readonly string[];
  choice: string;
  custom: string;
  onChoice: (choice: string) => void;
  onCustom: (custom: string) => void;
}) {
  return (
    <View style={styles.block}>
      <Text style={ui.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((option) => (
          <Pressable key={option} onPress={() => onChoice(option)} style={[styles.chip, choice === option && styles.chipOn]}>
            <Text style={styles.chipText}>{option}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => onChoice(CUSTOM_MOVE)} style={[styles.chip, choice === CUSTOM_MOVE && styles.chipOn]}>
          <Text style={styles.chipText}>Write your own</Text>
        </Pressable>
      </View>
      {choice === CUSTOM_MOVE ? <TextInput value={custom} onChangeText={onCustom} style={styles.input} placeholderTextColor={colors.secondary} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 32 },
  kicker: { color: colors.gold, fontWeight: '700', marginBottom: 6 },
  block: { marginTop: 12, gap: 8 },
  input: { marginTop: 6, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, color: colors.text, borderRadius: 10, padding: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { borderColor: colors.gold },
  chipText: { color: colors.text, fontWeight: '700' },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.text },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statLabel: { color: colors.text, width: 72, fontWeight: '700' },
  statValue: { color: colors.gold, width: 32, textAlign: 'center', fontWeight: '800' },
  stepper: { backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.cardBorder, paddingHorizontal: 12, paddingVertical: 6 },
  stepperText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  meta: { color: colors.secondary },
  review: { color: colors.text, fontSize: 24, fontWeight: '800' },
  link: { color: colors.gold, fontWeight: '800', marginTop: 8 },
  error: { color: colors.heel, marginTop: 8 },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 },
  next: { backgroundColor: colors.gold, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  nextText: { color: colors.background, fontWeight: '800' },
});
