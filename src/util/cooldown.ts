const cooldowns = new Map<string, number>();

export function markCooldown(provider: string, durationMs: number, now = Date.now()): void {
  cooldowns.set(provider, now + durationMs);
}

export function getCooldownRemaining(provider: string, now = Date.now()): number {
  const until = cooldowns.get(provider);
  if (until === undefined) return 0;
  if (until <= now) {
    cooldowns.delete(provider);
    return 0;
  }
  return until - now;
}

export function clearCooldowns(): void {
  cooldowns.clear();
}
