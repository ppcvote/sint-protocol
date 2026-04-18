import { describe, it, expect } from 'vitest';
import { SimulatorValidator } from '../simulation/simulator-validator';

describe('SimulatorValidator', () => {
  it('records simulation result', () => {
    const validator = new SimulatorValidator();

    const result = validator.recordSimulation(
      'physics',
      { x: 10, y: 20 },
      0.95,
      25,
    );

    expect(result.simulationId).toBeDefined();
    expect(result.type).toBe('physics');
    expect(result.confidenceScore).toBe(0.95);
    expect(result.executionTimeMs).toBe(25);
  });

  it('clamps confidence to 0-1', () => {
    const validator = new SimulatorValidator();

    const result = validator.recordSimulation('physics', 100, 1.5, 10);
    expect(result.confidenceScore).toBe(1);

    const result2 = validator.recordSimulation('physics', 100, -0.5, 10);
    expect(result2.confidenceScore).toBe(0);
  });

  it('validates simulation with perfect match', () => {
    const validator = new SimulatorValidator();

    const sim = validator.recordSimulation(
      'physics',
      { distance: 50 },
      0.9,
      15,
    );

    const validation = validator.validateSimulation(sim.simulationId, {
      distance: 50,
    });

    expect(validation!.matchScore).toBe(1);
    expect(validation!.withinTolerance).toBe(true);
  });

  it('detects simulation mismatch', () => {
    const validator = new SimulatorValidator();

    const sim = validator.recordSimulation('physics', 100, 0.9, 20);

    const validation = validator.validateSimulation(sim.simulationId, 50);

    expect(validation!.matchScore).toBeLessThanOrEqual(0.5);
    expect(validation!.withinTolerance).toBe(false);
  });

  it('applies tolerance thresholds', () => {
    const validator = new SimulatorValidator();

    // Physics has 5% tolerance
    const sim1 = validator.recordSimulation('physics', 100, 0.9, 10);
    const v1 = validator.validateSimulation(sim1.simulationId, 103); // 3% error
    expect(v1!.withinTolerance).toBe(true);

    const v2 = validator.validateSimulation(
      sim1.simulationId,
      107, // 7% error
    );
    expect(v2!.withinTolerance).toBe(false);
  });

  it('calculates simulator reliability', () => {
    const validator = new SimulatorValidator();

    for (let i = 0; i < 5; i++) {
      const sim = validator.recordSimulation('sensor-fusion', 100, 0.85, 5);
      validator.validateSimulation(sim.simulationId, 100); // Perfect match
    }

    const isReliable = validator.isSimulatorReliable('sensor-fusion');
    expect(isReliable).toBe(false); // Only 5 samples, need 10+
  });

  it('tracks reliability over time', () => {
    const validator = new SimulatorValidator();

    // Record 10 successful simulations
    for (let i = 0; i < 10; i++) {
      const sim = validator.recordSimulation('outcome-prediction', 100, 0.85, 10);
      validator.validateSimulation(sim.simulationId, 100);
    }

    const calibration = validator.getCalibration('outcome-prediction');
    expect(calibration!.sampleSize).toBe(10);
    expect(calibration!.successRate).toBe(1); // All perfect matches
  });

  it('enforces tier requirements for simulation usage', () => {
    const validator = new SimulatorValidator();

    const sim = validator.recordSimulation('physics', 50, 0.95, 12);

    // Simulate successful validations
    for (let i = 0; i < 15; i++) {
      validator.validateSimulation(sim.simulationId, 50);
    }

    // T0 always works
    expect(validator.canRelyOnSimulation(sim.simulationId, 'T0')).toBe(true);

    // T3 requires high success rate
    expect(validator.canRelyOnSimulation(sim.simulationId, 'T3')).toBe(true);
  });

  it('requires high confidence for high tiers', () => {
    const validator = new SimulatorValidator();

    const lowConfidenceSim = validator.recordSimulation(
      'physics',
      100,
      0.5, // Low confidence
      10,
    );

    // Populate validation history
    for (let i = 0; i < 15; i++) {
      validator.validateSimulation(lowConfidenceSim.simulationId, 100);
    }

    // Should not be reliable for T2/T3 due to low confidence
    expect(
      validator.canRelyOnSimulation(lowConfidenceSim.simulationId, 'T2'),
    ).toBe(false);
  });

  it('retrieves validation result', () => {
    const validator = new SimulatorValidator();

    const sim = validator.recordSimulation('safety-check', 100, 0.95, 5);
    const validation = validator.validateSimulation(sim.simulationId, 102);

    const retrieved = validator.getValidationResult(sim.simulationId);
    expect(retrieved).toEqual(validation);
  });

  it('tracks validation history per type', () => {
    const validator = new SimulatorValidator();

    for (let i = 0; i < 5; i++) {
      const sim = validator.recordSimulation('physics', i * 10, 0.9, 10);
      validator.validateSimulation(sim.simulationId, i * 10);
    }

    const history = validator.getValidationHistory('physics');
    expect(history).toHaveLength(5);
  });

  it('handles invalid simulation IDs gracefully', () => {
    const validator = new SimulatorValidator();

    const validation = validator.validateSimulation('fake-id', 100);
    expect(validation).toBeNull();

    const result = validator.getValidationResult('fake-id');
    expect(result).toBeUndefined();
  });

  it('sets custom tolerance', () => {
    const validator = new SimulatorValidator();

    validator.setTolerance('physics', 0.2); // 20% tolerance

    const retrieved = validator.getTolerance('physics');
    expect(retrieved).toBe(0.2);
  });

  it('gets success rate per type', () => {
    const validator = new SimulatorValidator();

    // Record simulations with mixed success
    const sim1 = validator.recordSimulation('sensor-fusion', 100, 0.85, 5);
    const sim2 = validator.recordSimulation('sensor-fusion', 200, 0.85, 6);

    validator.validateSimulation(sim1.simulationId, 100); // Perfect
    validator.validateSimulation(sim2.simulationId, 250); // Poor

    const rate = validator.getSuccessRate('sensor-fusion');
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThan(1);
  });

  it('clamps custom tolerance to 0-1', () => {
    const validator = new SimulatorValidator();

    validator.setTolerance('physics', 1.5);
    expect(validator.getTolerance('physics')).toBe(1);

    validator.setTolerance('physics', -0.5);
    expect(validator.getTolerance('physics')).toBe(0);
  });

  it('returns undefined calibration for uninitialized type', () => {
    const validator = new SimulatorValidator();

    const calibration = validator.getCalibration('physics');
    expect(calibration).toBeUndefined();

    const isReliable = validator.isSimulatorReliable('physics');
    expect(isReliable).toBe(false);
  });
});
