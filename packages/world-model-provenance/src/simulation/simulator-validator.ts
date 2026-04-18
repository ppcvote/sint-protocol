export type SimulationType = 'physics' | 'sensor-fusion' | 'outcome-prediction' | 'safety-check';

export interface SimulationResult {
  simulationId: string;
  type: SimulationType;
  predictedOutcome: unknown;
  confidenceScore: number; // 0-1
  executionTimeMs: number;
  timestamp: Date;
}

export interface ValidationResult {
  simulationId: string;
  actualOutcome: unknown;
  predictedOutcome: unknown;
  matchScore: number; // 0-1, higher = better match
  withinTolerance: boolean;
  toleranceThreshold: number;
  validatedAt: Date;
}

export interface SimulatorCalibration {
  type: SimulationType;
  successRate: number;
  averageError: number;
  lastCalibrationMs: Date;
  sampleSize: number;
}

export class SimulatorValidator {
  private simulations = new Map<string, SimulationResult>();
  private validations = new Map<string, ValidationResult>();
  private calibrations = new Map<SimulationType, SimulatorCalibration>();

  private tolerances: Record<SimulationType, number> = {
    physics: 0.05, // 5% tolerance
    'sensor-fusion': 0.1, // 10% tolerance
    'outcome-prediction': 0.15, // 15% tolerance
    'safety-check': 0.05, // 5% tolerance (strict)
  };

  recordSimulation(
    type: SimulationType,
    predictedOutcome: unknown,
    confidenceScore: number,
    executionTimeMs: number,
  ): SimulationResult {
    const simulationId = `sim-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const result: SimulationResult = {
      simulationId,
      type,
      predictedOutcome,
      confidenceScore: Math.min(1, Math.max(0, confidenceScore)),
      executionTimeMs,
      timestamp: new Date(),
    };

    this.simulations.set(simulationId, result);
    return result;
  }

  validateSimulation(
    simulationId: string,
    actualOutcome: unknown,
  ): ValidationResult | null {
    const simulation = this.simulations.get(simulationId);
    if (!simulation) return null;

    const matchScore = this._calculateMatchScore(
      simulation.predictedOutcome,
      actualOutcome,
    );
    const tolerance = this.tolerances[simulation.type];
    const withinTolerance = matchScore >= 1 - tolerance;

    const validation: ValidationResult = {
      simulationId,
      actualOutcome,
      predictedOutcome: simulation.predictedOutcome,
      matchScore,
      withinTolerance,
      toleranceThreshold: tolerance,
      validatedAt: new Date(),
    };

    this.validations.set(simulationId, validation);

    // Update calibration
    this._updateCalibration(simulation.type, matchScore);

    return validation;
  }

  getValidationResult(simulationId: string): ValidationResult | undefined {
    return this.validations.get(simulationId);
  }

  isSimulatorReliable(type: SimulationType): boolean {
    const calibration = this.calibrations.get(type);
    if (!calibration) return false;

    // Reliable if success rate > 80% with at least 10 samples
    return calibration.successRate > 0.8 && calibration.sampleSize >= 10;
  }

  getCalibration(type: SimulationType): SimulatorCalibration | undefined {
    return this.calibrations.get(type);
  }

  setTolerance(type: SimulationType, tolerance: number): void {
    this.tolerances[type] = Math.min(1, Math.max(0, tolerance));
  }

  getTolerance(type: SimulationType): number {
    return this.tolerances[type];
  }

  getSuccessRate(type: SimulationType): number {
    const calibration = this.calibrations.get(type);
    return calibration ? calibration.successRate : 0;
  }

  getValidationHistory(type: SimulationType): ValidationResult[] {
    const results: ValidationResult[] = [];
    for (const validation of this.validations.values()) {
      const sim = this.simulations.get(validation.simulationId);
      if (sim && sim.type === type) {
        results.push(validation);
      }
    }
    return results;
  }

  canRelyOnSimulation(simulationId: string, tier: 'T0' | 'T1' | 'T2' | 'T3'): boolean {
    const simulation = this.simulations.get(simulationId);
    if (!simulation) return false;

    const calibration = this.calibrations.get(simulation.type);
    if (!calibration) return false;

    // T0 can use simulation always (read-only)
    if (tier === 'T0') return true;

    // T1 needs > 70% success rate
    if (tier === 'T1') return calibration.successRate > 0.7;

    // T2 needs > 85% success rate and confidence > 0.8
    if (tier === 'T2') {
      return calibration.successRate > 0.85 && simulation.confidenceScore > 0.8;
    }

    // T3 needs > 95% success rate and high confidence
    if (tier === 'T3') {
      return calibration.successRate > 0.95 && simulation.confidenceScore > 0.9;
    }

    return false;
  }

  private _calculateMatchScore(
    predicted: unknown,
    actual: unknown,
  ): number {
    if (typeof predicted === 'number' && typeof actual === 'number') {
      const diff = Math.abs(predicted - actual);
      const max = Math.max(Math.abs(predicted), Math.abs(actual), 1);
      return Math.max(0, 1 - diff / max);
    }

    if (JSON.stringify(predicted) === JSON.stringify(actual)) {
      return 1;
    }

    return 0;
  }

  private _updateCalibration(type: SimulationType, matchScore: number): void {
    let calibration = this.calibrations.get(type);

    if (!calibration) {
      calibration = {
        type,
        successRate: matchScore,
        averageError: 1 - matchScore,
        lastCalibrationMs: new Date(),
        sampleSize: 1,
      };
    } else {
      const oldSuccessCount = calibration.successRate * calibration.sampleSize;
      const newSampleSize = calibration.sampleSize + 1;
      calibration.successRate = (oldSuccessCount + matchScore) / newSampleSize;
      calibration.averageError =
        (calibration.averageError * calibration.sampleSize + (1 - matchScore)) /
        newSampleSize;
      calibration.sampleSize = newSampleSize;
      calibration.lastCalibrationMs = new Date();
    }

    this.calibrations.set(type, calibration);
  }
}
