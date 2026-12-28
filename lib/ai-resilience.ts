import { incrementMetric, recordOperationalEvent } from '@/lib/observability';

export type AiProvider = 'gemini' | 'openai';
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ProviderCircuitRecord {
  state: CircuitState;
  consecutiveFailures: number;
  openedAt: number;
  lastError?: string;
  lastSuccessAt?: number;
}

export const DEFAULT_AI_CIRCUIT_CONFIG = {
  failureThreshold: 3,
  cooldownMs: 60_000,
  timeoutMs: 18_000,
};

const globalForAiCircuit = globalThis as unknown as {
  __seenAiCircuitBreakers?: Record<AiProvider, ProviderCircuitRecord>;
};

function createInitialRecord(): ProviderCircuitRecord {
  return {
    state: 'CLOSED',
    consecutiveFailures: 0,
    openedAt: 0,
  };
}

function getCircuitRegistry(): Record<AiProvider, ProviderCircuitRecord> {
  if (!globalForAiCircuit.__seenAiCircuitBreakers) {
    globalForAiCircuit.__seenAiCircuitBreakers = {
      gemini: createInitialRecord(),
      openai: createInitialRecord(),
    };
  }
  return globalForAiCircuit.__seenAiCircuitBreakers;
}

export function getEffectiveCircuitState(
  record: ProviderCircuitRecord | undefined,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_AI_CIRCUIT_CONFIG.cooldownMs
): CircuitState {
  if (!record || record.state === 'CLOSED') return 'CLOSED';
  if (record.state === 'OPEN' && nowMs - record.openedAt >= cooldownMs) {
    return 'HALF_OPEN';
  }
  return record.state;
}

export function resolveAiProviderOrder(
  preferred: AiProvider,
  keys: { gemini?: string; openai?: string },
  states?: Record<AiProvider, ProviderCircuitRecord>,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_AI_CIRCUIT_CONFIG.cooldownMs
): AiProvider[] {
  const secondary: AiProvider = preferred === 'gemini' ? 'openai' : 'gemini';
  const configured = ([preferred, secondary] as AiProvider[]).filter((p) =>
    Boolean(keys[p] && keys[p]!.trim().length > 0)
  );
  if (configured.length === 0) return [];
  if (!states) return configured;

  const healthyOrHalfOpen: AiProvider[] = [];
  const openProviders: AiProvider[] = [];

  for (const p of configured) {
    const effective = getEffectiveCircuitState(states[p], nowMs, cooldownMs);
    if (effective === 'OPEN') {
      openProviders.push(p);
    } else {
      healthyOrHalfOpen.push(p);
    }
  }

  if (healthyOrHalfOpen.length > 0) {
    return healthyOrHalfOpen;
  }

  // If every configured provider has an OPEN circuit, probe the one opened longest ago
  return openProviders.sort(
    (a, b) => (states[a]?.openedAt || 0) - (states[b]?.openedAt || 0)
  );
}

export function recordProviderSuccess(provider: AiProvider): void {
  const reg = getCircuitRegistry();
  reg[provider] = {
    state: 'CLOSED',
    consecutiveFailures: 0,
    openedAt: 0,
    lastSuccessAt: Date.now(),
  };
}

export function recordProviderFailure(
  provider: AiProvider,
  error: unknown,
  threshold = DEFAULT_AI_CIRCUIT_CONFIG.failureThreshold
): boolean {
  const reg = getCircuitRegistry();
  const prev = reg[provider] || createInitialRecord();
  const consecutiveFailures = prev.consecutiveFailures + 1;
  const errMsg = error instanceof Error ? error.message : String(error || 'Unknown error');
  const trippedNow = consecutiveFailures >= threshold && prev.state !== 'OPEN';

  reg[provider] = {
    state: consecutiveFailures >= threshold ? 'OPEN' : 'CLOSED',
    consecutiveFailures,
    openedAt: consecutiveFailures >= threshold ? Date.now() : prev.openedAt,
    lastError: errMsg.slice(0, 200),
    lastSuccessAt: prev.lastSuccessAt,
  };

  if (trippedNow) {
    incrementMetric('aiCircuitTrips');
    recordOperationalEvent({
      action: 'AI_CIRCUIT_TRIP',
      severity: 'warn',
      message: `AI circuit breaker tripped for provider ${provider}`,
      metadata: {
        provider,
        consecutiveFailures,
        error: errMsg.slice(0, 180),
      },
      cooldownMs: 30_000,
    }).catch(() => {});
  }

  return trippedNow;
}

export function getAiCircuitSnapshot(nowMs = Date.now()) {
  const reg = getCircuitRegistry();
  return {
    gemini: {
      ...reg.gemini,
      effectiveState: getEffectiveCircuitState(reg.gemini, nowMs),
    },
    openai: {
      ...reg.openai,
      effectiveState: getEffectiveCircuitState(reg.openai, nowMs),
    },
  };
}

export function resetAiCircuitBreakersForTests(): void {
  globalForAiCircuit.__seenAiCircuitBreakers = {
    gemini: createInitialRecord(),
    openai: createInitialRecord(),
  };
}

export async function executeWithAiFailover<T>(params: {
  preferredProvider: AiProvider;
  keys: { gemini?: string; openai?: string };
  timeoutMs?: number;
  execute: (provider: AiProvider, apiKey: string) => Promise<T>;
}): Promise<{ result: T; usedProvider: AiProvider; failoverUsed: boolean }> {
  const reg = getCircuitRegistry();
  const order = resolveAiProviderOrder(params.preferredProvider, params.keys, reg);
  if (order.length === 0) {
    throw new Error('API_KEY_MISSING');
  }

  incrementMetric('aiRequests');
  const timeoutMs = params.timeoutMs ?? DEFAULT_AI_CIRCUIT_CONFIG.timeoutMs;
  let lastError: unknown = null;

  for (let i = 0; i < order.length; i++) {
    const provider = order[i];
    const apiKey = params.keys[provider]!;
    const failoverUsed = provider !== params.preferredProvider;

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const result = await Promise.race<T>([
        params.execute(provider, apiKey),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`AI_PROVIDER_TIMEOUT:${provider}`));
          }, timeoutMs);
        }),
      ]);

      if (timer) clearTimeout(timer);
      recordProviderSuccess(provider);

      if (failoverUsed) {
        incrementMetric('aiFailovers');
        recordOperationalEvent({
          action: 'AI_PROVIDER_FAILOVER',
          severity: 'warn',
          message: `AI request failed over from ${params.preferredProvider} to ${provider}`,
          metadata: {
            fromProvider: params.preferredProvider,
            toProvider: provider,
          },
          cooldownMs: 30_000,
        }).catch(() => {});
      }

      return { result, usedProvider: provider, failoverUsed };
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastError = err;
      recordProviderFailure(provider, err);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI_EXECUTION_FAILED');
}
