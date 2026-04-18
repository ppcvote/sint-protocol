import { createHash } from 'crypto';

export type AssumptionCategory =
  | 'physics'
  | 'sensors'
  | 'actuators'
  | 'environment'
  | 'agent-state'
  | 'human-intent';

export type AssumptionStatus = 'active' | 'validated' | 'invalidated' | 'expired';

export interface Assumption {
  id: string;
  category: AssumptionCategory;
  description: string;
  confidence: number; // 0-1
  createdAt: Date;
  expiresAt: Date;
  status: AssumptionStatus;
  validationMethod: string;
  sourceWorldState: string;
}

export interface AssumptionValidation {
  assumptionId: string;
  timestamp: Date;
  isValid: boolean;
  evidenceHash: string;
  validator: string;
}

export interface LedgerEntry {
  entryId: string;
  assumption: Assumption;
  validations: AssumptionValidation[];
  ledgerHash: string;
  previousHash: string;
}

export class AssumptionLedger {
  private assumptions = new Map<string, Assumption>();
  private validations = new Map<string, AssumptionValidation[]>();
  private ledgerChain: LedgerEntry[] = [];
  private lastHash = '0';

  createAssumption(
    category: AssumptionCategory,
    description: string,
    confidence: number,
    expirationMs: number,
    validationMethod: string,
    sourceWorldState: string,
  ): Assumption {
    const id = `assumption-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expirationMs);

    const assumption: Assumption = {
      id,
      category,
      description,
      confidence: Math.min(1, Math.max(0, confidence)),
      createdAt: now,
      expiresAt,
      status: 'active',
      validationMethod,
      sourceWorldState,
    };

    this.assumptions.set(id, assumption);
    this.validations.set(id, []);

    return assumption;
  }

  validateAssumption(
    assumptionId: string,
    isValid: boolean,
    evidenceHash: string,
    validator: string,
  ): boolean {
    const assumption = this.assumptions.get(assumptionId);
    if (!assumption) return false;

    const validation: AssumptionValidation = {
      assumptionId,
      timestamp: new Date(),
      isValid,
      evidenceHash,
      validator,
    };

    const validations = this.validations.get(assumptionId) || [];
    validations.push(validation);
    this.validations.set(assumptionId, validations);

    // Update assumption status based on validation
    if (!isValid) {
      assumption.status = 'invalidated';
    } else {
      assumption.status = 'validated';
    }

    this._appendToLedger(assumption, validation);
    return true;
  }

  checkAssumptionValidity(assumptionId: string): boolean {
    const assumption = this.assumptions.get(assumptionId);
    if (!assumption) return false;

    const now = new Date();
    if (assumption.expiresAt < now) {
      assumption.status = 'expired';
      return false;
    }

    if (assumption.status === 'invalidated') return false;

    return true;
  }

  getAssumptionsByCategory(category: AssumptionCategory): Assumption[] {
    const results: Assumption[] = [];
    for (const assumption of this.assumptions.values()) {
      if (assumption.category === category) {
        results.push(assumption);
      }
    }
    return results;
  }

  getValidationCount(assumptionId: string): number {
    return (this.validations.get(assumptionId) || []).length;
  }

  getValidationHistory(assumptionId: string): AssumptionValidation[] {
    return this.validations.get(assumptionId) || [];
  }

  getAverageConfidence(category: AssumptionCategory): number {
    const assumptions = this.getAssumptionsByCategory(category);
    if (assumptions.length === 0) return 0;

    const sum = assumptions.reduce((acc, a) => acc + a.confidence, 0);
    return sum / assumptions.length;
  }

  verifyLedgerIntegrity(): boolean {
    let currentHash = '0';

    for (const entry of this.ledgerChain) {
      if (entry.previousHash !== currentHash) {
        return false;
      }
      currentHash = entry.ledgerHash;
    }

    this.lastHash = currentHash;
    return true;
  }

  exportLedger(): LedgerEntry[] {
    return [...this.ledgerChain];
  }

  private _appendToLedger(
    assumption: Assumption,
    validation: AssumptionValidation,
  ): void {
    const entryData = `${assumption.id}:${validation.timestamp.toISOString()}:${validation.isValid}:${validation.validator}`;
    const ledgerHash = createHash('sha256').update(entryData).digest('hex');

    const entry: LedgerEntry = {
      entryId: `entry-${Date.now()}`,
      assumption,
      validations: [validation],
      ledgerHash,
      previousHash: this.lastHash,
    };

    this.ledgerChain.push(entry);
    this.lastHash = ledgerHash;
  }

  getAssumption(assumptionId: string): Assumption | undefined {
    return this.assumptions.get(assumptionId);
  }
}
