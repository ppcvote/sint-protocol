import { describe, it, expect } from 'vitest';
import { AssumptionLedger } from '../ledger/assumption-ledger';

describe('AssumptionLedger', () => {
  it('creates assumption with defaults', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'physics',
      'gravity = 9.81 m/s²',
      0.95,
      3600000, // 1 hour expiry
      'sensor-calibration',
      'world-state-1',
    );

    expect(assumption.id).toBeDefined();
    expect(assumption.category).toBe('physics');
    expect(assumption.confidence).toBe(0.95);
    expect(assumption.status).toBe('active');
  });

  it('clamps confidence to 0-1', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'sensors',
      'camera calibrated',
      1.5, // should clamp to 1.0
      3600000,
      'manual',
      'world-state-1',
    );

    expect(assumption.confidence).toBe(1);
  });

  it('validates assumption and updates status', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'environment',
      'room temperature stable',
      0.8,
      3600000,
      'sensor-check',
      'world-state-1',
    );

    const result = ledger.validateAssumption(
      assumption.id,
      true,
      'hash-abc123',
      'validator-1',
    );

    expect(result).toBe(true);

    const updated = ledger.getAssumption(assumption.id);
    expect(updated!.status).toBe('validated');
  });

  it('marks assumption as invalidated', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'agent-state',
      'robot in safe zone',
      0.9,
      3600000,
      'position-sensor',
      'world-state-1',
    );

    ledger.validateAssumption(assumption.id, false, 'hash-xyz789', 'validator-2');

    expect(ledger.checkAssumptionValidity(assumption.id)).toBe(false);
  });

  it('tracks assumption validity', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'physics',
      'friction coefficient 0.3',
      0.85,
      3600000,
      'empirical-test',
      'world-state-1',
    );

    expect(ledger.checkAssumptionValidity(assumption.id)).toBe(true);
  });

  it('filters assumptions by category', () => {
    const ledger = new AssumptionLedger();

    ledger.createAssumption(
      'physics',
      'assumption 1',
      0.9,
      3600000,
      'method-1',
      'world-state-1',
    );
    ledger.createAssumption(
      'physics',
      'assumption 2',
      0.8,
      3600000,
      'method-2',
      'world-state-1',
    );
    ledger.createAssumption(
      'sensors',
      'assumption 3',
      0.85,
      3600000,
      'method-3',
      'world-state-1',
    );

    const physicsAssumptions = ledger.getAssumptionsByCategory('physics');
    expect(physicsAssumptions).toHaveLength(2);

    const sensorAssumptions = ledger.getAssumptionsByCategory('sensors');
    expect(sensorAssumptions).toHaveLength(1);
  });

  it('calculates average confidence per category', () => {
    const ledger = new AssumptionLedger();

    ledger.createAssumption(
      'physics',
      'assumption 1',
      0.9,
      3600000,
      'method-1',
      'world-state-1',
    );
    ledger.createAssumption(
      'physics',
      'assumption 2',
      0.8,
      3600000,
      'method-2',
      'world-state-1',
    );

    const avgConfidence = ledger.getAverageConfidence('physics');
    expect(avgConfidence).toBeCloseTo(0.85); // (0.9 + 0.8) / 2
  });

  it('maintains hash chain integrity', () => {
    const ledger = new AssumptionLedger();

    const assumption1 = ledger.createAssumption(
      'physics',
      'assumption 1',
      0.9,
      3600000,
      'method-1',
      'world-state-1',
    );

    const assumption2 = ledger.createAssumption(
      'sensors',
      'assumption 2',
      0.85,
      3600000,
      'method-2',
      'world-state-1',
    );

    ledger.validateAssumption(assumption1.id, true, 'hash-1', 'validator-1');
    ledger.validateAssumption(assumption2.id, true, 'hash-2', 'validator-2');

    const isValid = ledger.verifyLedgerIntegrity();
    expect(isValid).toBe(true);
  });

  it('exports ledger entries', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'physics',
      'test assumption',
      0.9,
      3600000,
      'test-method',
      'world-state-1',
    );

    ledger.validateAssumption(assumption.id, true, 'hash-abc', 'validator-1');

    const exported = ledger.exportLedger();
    expect(exported.length).toBeGreaterThan(0);
    expect(exported[0]!.assumption.id).toBe(assumption.id);
  });

  it('returns validation history', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'environment',
      'test',
      0.8,
      3600000,
      'method',
      'world-state-1',
    );

    ledger.validateAssumption(assumption.id, true, 'hash-1', 'validator-1');
    ledger.validateAssumption(assumption.id, true, 'hash-2', 'validator-1');

    const history = ledger.getValidationHistory(assumption.id);
    expect(history).toHaveLength(2);
  });

  it('counts validations per assumption', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'agent-state',
      'test',
      0.75,
      3600000,
      'method',
      'world-state-1',
    );

    ledger.validateAssumption(assumption.id, true, 'hash-1', 'v1');
    ledger.validateAssumption(assumption.id, true, 'hash-2', 'v2');
    ledger.validateAssumption(assumption.id, false, 'hash-3', 'v3');

    const count = ledger.getValidationCount(assumption.id);
    expect(count).toBe(3);
  });

  it('handles non-existent assumptions gracefully', () => {
    const ledger = new AssumptionLedger();

    const result = ledger.validateAssumption(
      'fake-id',
      true,
      'hash',
      'validator',
    );
    expect(result).toBe(false);

    const retrieved = ledger.getAssumption('fake-id');
    expect(retrieved).toBeUndefined();
  });

  it('detects expired assumptions', () => {
    const ledger = new AssumptionLedger();

    const assumption = ledger.createAssumption(
      'physics',
      'assumption',
      0.9,
      -1000, // Already expired
      'method',
      'world-state-1',
    );

    expect(ledger.checkAssumptionValidity(assumption.id)).toBe(false);

    const retrieved = ledger.getAssumption(assumption.id);
    expect(retrieved!.status).toBe('expired');
  });
});
