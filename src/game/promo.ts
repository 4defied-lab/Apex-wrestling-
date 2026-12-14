import type { Alignment, StatBuffs } from '../engine/matchEngine';

export interface PromoInput {
  text: string;
  alignment: Alignment;
  micSkill: number;
}

export interface PromoEvaluation {
  cheers: number;
  boos: number;
  buffs: StatBuffs;
  label: string;
  reaction: string;
}

const FACE_WORDS = ['city', 'promise', 'together', 'stand', 'heart', 'fight', 'home', 'hope'];
const HEEL_WORDS = ['kneel', 'mine', 'fear', 'bow', 'silence', 'take', 'crown', 'beg'];

/**
 * Mock promo read. The signature is async so a later LLM call can replace the body
 * without the booth UI changing.
 */
export async function evaluatePromo(input: PromoInput): Promise<PromoEvaluation> {
  const text = input.text.trim();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  let craft = 0;
  for (const word of words) {
    if (FACE_WORDS.includes(word)) craft += input.alignment === 'face' ? 3 : 1;
    if (HEEL_WORDS.includes(word)) craft += input.alignment === 'heel' ? 3 : 1;
  }
  const lengthScore = Math.min(36, Math.round(text.length / 8));
  const micScore = Math.round(input.micSkill / 10);
  const pop = clamp(28 + lengthScore + micScore + Math.min(28, craft + Math.min(words.length, 12)), 8, 94);
  if (input.alignment === 'neutral') {
    return {
      cheers: 50,
      boos: 50,
      buffs: { micSkill: 4 },
      label: '+4 Mic Skill',
      reaction: 'The crowd is still making up its mind.',
    };
  }
  const cheers = input.alignment === 'face' ? pop : 100 - pop;
  const boos = 100 - cheers;
  const margin = Math.abs(cheers - boos);
  const amount = margin >= 46 ? 10 : margin >= 24 ? 7 : 4;
  const secondary = Math.max(2, Math.round(amount / 2));
  const buffs: StatBuffs =
    input.alignment === 'face'
      ? { micSkill: amount, agility: secondary }
      : { micSkill: amount, power: secondary };
  const label =
    input.alignment === 'face'
      ? `+${amount} Mic Skill, +${secondary} Agility`
      : `+${amount} Mic Skill, +${secondary} Power`;
  const reaction =
    input.alignment === 'face'
      ? cheers >= boos
        ? 'The cheap seats are on their feet.'
        : 'Polite applause. The building is still deciding.'
      : boos >= cheers
        ? 'Heat. Real heat. They want to see you lose.'
        : 'The jeers never quite caught. Cut it shorter next time.';
  return { cheers, boos, buffs, label, reaction };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
