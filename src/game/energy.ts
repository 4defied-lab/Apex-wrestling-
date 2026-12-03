export const ENERGY_MAX = 100;
export const TRAIN_COST = 10;
/** One energy returns on this interval while the bar is not full. */
export const ENERGY_REGEN_MS = 3 * 60 * 1000;

export function applyEnergyRegen(
  energy: number,
  updatedAt: number,
  now: number,
): { energy: number; energyUpdatedAt: number } {
  if (energy >= ENERGY_MAX || now <= updatedAt) {
    return { energy: Math.min(ENERGY_MAX, energy), energyUpdatedAt: energy >= ENERGY_MAX ? now : updatedAt };
  }
  const gained = Math.floor((now - updatedAt) / ENERGY_REGEN_MS);
  if (gained <= 0) return { energy, energyUpdatedAt: updatedAt };
  const next = Math.min(ENERGY_MAX, energy + gained);
  const spent = (next - energy) * ENERGY_REGEN_MS;
  return { energy: next, energyUpdatedAt: updatedAt + spent };
}
