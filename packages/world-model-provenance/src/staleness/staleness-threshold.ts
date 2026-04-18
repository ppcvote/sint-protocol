export type DataSource = 'sensor' | 'simulator' | 'learned' | 'external' | 'inferred';

export interface StalenessMetric {
  source: DataSource;
  lastUpdateMs: number;
  maxStalenessMs: number;
  isStale: boolean;
  freshnessScore: number;
}

export interface WorldState {
  stateId: string;
  timestamp: number;
  sources: Map<DataSource, StalenessMetric>;
  isSafe: boolean;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
}

export class StalenessThresholdManager {
  private readonly DEFAULT_THRESHOLDS: Record<DataSource, number> = {
    sensor: 100, // 100ms for real sensors
    simulator: 500, // 500ms for simulator predictions
    learned: 1000, // 1s for ML models
    external: 2000, // 2s for external APIs
    inferred: 3000, // 3s for inferred state
  };

  private thresholds: Record<DataSource, number>;
  private worldStates = new Map<string, WorldState>();

  constructor(customThresholds?: Partial<Record<DataSource, number>>) {
    this.thresholds = { ...this.DEFAULT_THRESHOLDS, ...customThresholds };
  }

  registerWorldState(
    stateId: string,
    sources: Map<DataSource, { lastUpdateMs: number }>,
  ): WorldState {
    const now = Date.now();
    const metricsMap = new Map<DataSource, StalenessMetric>();

    let maxRiskLevel: 'low' | 'medium' | 'high' | 'critical' = 'low';

    for (const [source, { lastUpdateMs }] of sources) {
      const ageMs = now - lastUpdateMs;
      const maxStaleness = this.thresholds[source];
      const isStale = ageMs > maxStaleness;

      // Freshness score: 1.0 = fresh, 0.0 = stale
      const freshnessScore = Math.max(0, 1 - ageMs / (maxStaleness * 2));

      if (isStale && freshnessScore < 0.3) {
        maxRiskLevel = 'critical';
      } else if (isStale) {
        maxRiskLevel = 'high';
      } else if (freshnessScore < 0.5) {
        maxRiskLevel = 'medium';
      }

      metricsMap.set(source, {
        source,
        lastUpdateMs,
        maxStalenessMs: maxStaleness,
        isStale,
        freshnessScore,
      });
    }

    const worldState: WorldState = {
      stateId,
      timestamp: now,
      sources: metricsMap,
      isSafe: maxRiskLevel !== 'critical',
      riskLevel: maxRiskLevel,
    };

    this.worldStates.set(stateId, worldState);
    return worldState;
  }

  getWorldState(stateId: string): WorldState | undefined {
    return this.worldStates.get(stateId);
  }

  isFresh(stateId: string, source: DataSource): boolean {
    const state = this.worldStates.get(stateId);
    if (!state) return false;

    const metric = state.sources.get(source);
    return metric ? !metric.isStale : false;
  }

  getAllSourcesFresh(stateId: string): boolean {
    const state = this.worldStates.get(stateId);
    if (!state) return false;

    for (const metric of state.sources.values()) {
      if (metric.isStale) return false;
    }
    return true;
  }

  getMinimumFreshness(stateId: string): number {
    const state = this.worldStates.get(stateId);
    if (!state) return 0;

    let minFreshness = 1;
    for (const metric of state.sources.values()) {
      minFreshness = Math.min(minFreshness, metric.freshnessScore);
    }
    return minFreshness;
  }

  setThreshold(source: DataSource, thresholdMs: number): void {
    this.thresholds[source] = thresholdMs;
  }

  canActOnTier(stateId: string, tier: 'T0' | 'T1' | 'T2' | 'T3'): boolean {
    const state = this.worldStates.get(stateId);
    if (!state) return false;

    // T0 can act with any freshness (read-only)
    if (tier === 'T0') return true;

    // T1 needs at least one sensor
    if (tier === 'T1') {
      const sensor = state.sources.get('sensor');
      return sensor ? !sensor.isStale : false;
    }

    // T2 needs sensors and simulator fresh
    if (tier === 'T2') {
      const sensor = state.sources.get('sensor');
      const simulator = state.sources.get('simulator');
      return (
        sensor &&
        !sensor.isStale &&
        simulator &&
        !simulator.isStale
      );
    }

    // T3 needs all sources fresh
    if (tier === 'T3') {
      return state.isSafe && this.getAllSourcesFresh(stateId);
    }

    return false;
  }
}
