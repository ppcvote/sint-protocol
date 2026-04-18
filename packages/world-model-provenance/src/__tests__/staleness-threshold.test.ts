import { describe, it, expect } from 'vitest';
import { StalenessThresholdManager } from '../staleness/staleness-threshold';

describe('StalenessThresholdManager', () => {
  it('creates world state with multiple sources', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 50 }],
      ['simulator', { lastUpdateMs: now - 200 }],
    ]);

    const state = manager.registerWorldState('state-1', sources);

    expect(state.stateId).toBe('state-1');
    expect(state.sources.size).toBe(2);
    expect(state.isSafe).toBe(true);
    expect(state.riskLevel).toBe('low');
  });

  it('detects stale sources', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 120 }], // 120ms age, threshold 100ms = STALE, freshness ~0.4 = HIGH
    ]);

    const state = manager.registerWorldState('state-2', sources);
    const sensorMetric = state.sources.get('sensor');

    expect(sensorMetric!.isStale).toBe(true);
    expect(state.riskLevel).toBe('high');
  });

  it('calculates freshness score', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 50 }], // 50% of threshold
    ]);

    const state = manager.registerWorldState('state-3', sources);
    const metric = state.sources.get('sensor')!;

    expect(metric.freshnessScore).toBeGreaterThan(0.5);
    expect(metric.freshnessScore).toBeLessThanOrEqual(1);
  });

  it('enforces tier requirements', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const freshSources = new Map([
      ['sensor', { lastUpdateMs: now - 50 }],
      ['simulator', { lastUpdateMs: now - 200 }],
    ]);

    const state = manager.registerWorldState('state-4', freshSources);

    expect(manager.canActOnTier(state.stateId, 'T0')).toBe(true);
    expect(manager.canActOnTier(state.stateId, 'T1')).toBe(true);
    expect(manager.canActOnTier(state.stateId, 'T2')).toBe(true);
  });

  it('requires all sources fresh for T3', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const staleSources = new Map([
      ['sensor', { lastUpdateMs: now - 200 }],
    ]);

    const state = manager.registerWorldState('state-5', staleSources);

    expect(manager.canActOnTier(state.stateId, 'T3')).toBe(false);
  });

  it('custom thresholds override defaults', () => {
    const manager = new StalenessThresholdManager({
      sensor: 500, // Override default 100ms
    });

    const now = Date.now();
    const sources = new Map([['sensor', { lastUpdateMs: now - 300 }]]);

    const state = manager.registerWorldState('state-6', sources);
    const metric = state.sources.get('sensor')!;

    expect(metric.isStale).toBe(false); // 300ms < 500ms threshold
  });

  it('tracks minimum freshness', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 90 }],
      ['simulator', { lastUpdateMs: now - 800 }],
    ]);

    const state = manager.registerWorldState('state-7', sources);
    const minFreshness = manager.getMinimumFreshness(state.stateId);

    expect(minFreshness).toBeLessThan(0.5); // simulator is stale
  });

  it('detects critical risk', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 500 }],
    ]);

    const state = manager.registerWorldState('state-8', sources);

    expect(state.riskLevel).toBe('critical');
    expect(state.isSafe).toBe(false);
  });

  it('allows T0 on any staleness', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const veryOldSources = new Map([
      ['sensor', { lastUpdateMs: now - 10000 }],
    ]);

    const state = manager.registerWorldState('state-9', veryOldSources);

    expect(manager.canActOnTier(state.stateId, 'T0')).toBe(true);
  });

  it('requires sensor fresh for T1', () => {
    const manager = new StalenessThresholdManager();
    const now = Date.now();

    const sources = new Map([
      ['sensor', { lastUpdateMs: now - 200 }],
    ]);

    const state = manager.registerWorldState('state-10', sources);

    expect(manager.canActOnTier(state.stateId, 'T1')).toBe(false);
  });
});
