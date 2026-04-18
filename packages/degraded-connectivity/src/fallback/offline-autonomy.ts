export type OfflineDecision = 'EXECUTE' | 'BUFFER' | 'DENY';

export interface CachedPolicy {
  policyId: string;
  tier: 'T0' | 'T1';
  conditions: string[];
  lastUpdatedMs: Date;
  expiryMs: Date;
  isValid: boolean;
}

export interface OfflineAction {
  actionId: string;
  tier: 'T0' | 'T1';
  description: string;
  decision: OfflineDecision;
  rationale: string;
  timestamp: Date;
  policyApplied?: string;
}

export class OfflineAutonomyManager {
  private cachedPolicies = new Map<string, CachedPolicy>();
  private offlineActions: OfflineAction[] = [];
  private t0ExecutionAllowed = true;
  private t1ExecutionAllowed = true;
  private maxExecutionTime = 3600000; // 1 hour offline max

  registerCachedPolicy(
    policyId: string,
    tier: 'T0' | 'T1',
    conditions: string[],
    expiryMs: number,
  ): CachedPolicy {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiryMs);

    const policy: CachedPolicy = {
      policyId,
      tier,
      conditions,
      lastUpdatedMs: now,
      expiryMs: expiresAt,
      isValid: true,
    };

    this.cachedPolicies.set(policyId, policy);
    return policy;
  }

  makeOfflineDecision(
    actionId: string,
    tier: 'T0' | 'T1',
    description: string,
    conditions?: Record<string, unknown>,
  ): OfflineAction {
    let decision: OfflineDecision = 'DENY';
    let rationale = 'No matching policy found';
    let appliedPolicy: string | undefined;

    if (tier === 'T0') {
      if (this.t0ExecutionAllowed) {
        decision = 'EXECUTE';
        rationale = 'T0 (read-only) allowed offline';
      } else {
        rationale = 'T0 disabled in offline mode';
      }
    } else if (tier === 'T1') {
      if (!this.t1ExecutionAllowed) {
        rationale = 'T1 disabled in offline mode';
      } else {
        // Check cached policies
        const matchingPolicy = this._findMatchingPolicy(tier, conditions);
        if (matchingPolicy) {
          decision = 'BUFFER';
          rationale = `Buffered for replay using policy ${matchingPolicy.policyId}`;
          appliedPolicy = matchingPolicy.policyId;
        } else {
          rationale = 'No matching cached policy for T1 action';
        }
      }
    }

    const action: OfflineAction = {
      actionId,
      tier,
      description,
      decision,
      rationale,
      timestamp: new Date(),
      policyApplied: appliedPolicy,
    };

    this.offlineActions.push(action);
    return action;
  }

  allowT0Offline(allow: boolean): void {
    this.t0ExecutionAllowed = allow;
  }

  allowT1Offline(allow: boolean): void {
    this.t1ExecutionAllowed = allow;
  }

  isT0AllowedOffline(): boolean {
    return this.t0ExecutionAllowed;
  }

  isT1AllowedOffline(): boolean {
    return this.t1ExecutionAllowed;
  }

  getPoliciesForTier(tier: 'T0' | 'T1'): CachedPolicy[] {
    const now = new Date();
    const result: CachedPolicy[] = [];

    for (const policy of this.cachedPolicies.values()) {
      if (
        policy.tier === tier &&
        policy.isValid &&
        policy.expiryMs > now
      ) {
        result.push(policy);
      }
    }

    return result;
  }

  getOfflineActionHistory(tier?: 'T0' | 'T1'): OfflineAction[] {
    if (!tier) {
      return [...this.offlineActions];
    }
    return this.offlineActions.filter((a) => a.tier === tier);
  }

  invalidatePolicy(policyId: string): boolean {
    const policy = this.cachedPolicies.get(policyId);
    if (!policy) return false;

    policy.isValid = false;
    return true;
  }

  invalidatePoliciesForTier(tier: 'T0' | 'T1'): number {
    let count = 0;
    for (const policy of this.cachedPolicies.values()) {
      if (policy.tier === tier) {
        policy.isValid = false;
        count++;
      }
    }
    return count;
  }

  getValidPolicyCount(): number {
    const now = new Date();
    let count = 0;
    for (const policy of this.cachedPolicies.values()) {
      if (policy.isValid && policy.expiryMs > now) {
        count++;
      }
    }
    return count;
  }

  canExecuteOfflineAction(tier: 'T0' | 'T1'): boolean {
    return tier === 'T0' ? this.t0ExecutionAllowed : this.t1ExecutionAllowed;
  }

  setMaxExecutionTime(ms: number): void {
    this.maxExecutionTime = ms;
  }

  getMaxExecutionTime(): number {
    return this.maxExecutionTime;
  }

  private _findMatchingPolicy(
    tier: 'T0' | 'T1',
    conditions?: Record<string, unknown>,
  ): CachedPolicy | undefined {
    const now = new Date();

    for (const policy of this.cachedPolicies.values()) {
      if (
        policy.tier !== tier ||
        !policy.isValid ||
        policy.expiryMs <= now
      ) {
        continue;
      }

      if (!conditions) {
        return policy; // Return first valid policy
      }

      // Check if conditions match (simple substring matching)
      const conditionStr = JSON.stringify(conditions);
      const allMatch = policy.conditions.every((cond) =>
        conditionStr.includes(cond),
      );

      if (allMatch) {
        return policy;
      }
    }

    return undefined;
  }

  clearExpiredPolicies(): number {
    const now = new Date();
    let removed = 0;

    for (const [key, policy] of this.cachedPolicies.entries()) {
      if (policy.expiryMs <= now) {
        this.cachedPolicies.delete(key);
        removed++;
      }
    }

    return removed;
  }
}
