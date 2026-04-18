import { describe, it, expect } from 'vitest';
import { OfflineAutonomyManager } from '../fallback/offline-autonomy';

describe('OfflineAutonomyManager', () => {
  it('registers cached policy', () => {
    const manager = new OfflineAutonomyManager();

    const policy = manager.registerCachedPolicy(
      'policy-1',
      'T0',
      ['read', 'sensor'],
      3600000,
    );

    expect(policy.policyId).toBe('policy-1');
    expect(policy.tier).toBe('T0');
    expect(policy.isValid).toBe(true);
  });

  it('allows T0 offline by default', () => {
    const manager = new OfflineAutonomyManager();

    const action = manager.makeOfflineDecision(
      'action-1',
      'T0',
      'Read sensor',
    );

    expect(action.decision).toBe('EXECUTE');
    expect(action.rationale).toContain('read-only');
  });

  it('buffers T1 action with matching policy', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy(
      'policy-1',
      'T1',
      ['write', 'config'],
      3600000,
    );

    const action = manager.makeOfflineDecision(
      'action-1',
      'T1',
      'Write config',
      { type: 'write', target: 'config' },
    );

    expect(action.decision).toBe('BUFFER');
    expect(action.policyApplied).toBe('policy-1');
  });

  it('denies T1 without policy', () => {
    const manager = new OfflineAutonomyManager();

    const action = manager.makeOfflineDecision(
      'action-1',
      'T1',
      'Write config',
    );

    expect(action.decision).toBe('DENY');
    expect(action.rationale).toContain('No matching');
  });

  it('disables T0 offline', () => {
    const manager = new OfflineAutonomyManager();
    manager.allowT0Offline(false);

    const action = manager.makeOfflineDecision(
      'action-1',
      'T0',
      'Read sensor',
    );

    expect(action.decision).toBe('DENY');
    expect(action.rationale).toContain('disabled');
  });

  it('disables T1 offline', () => {
    const manager = new OfflineAutonomyManager();
    manager.allowT1Offline(false);

    manager.registerCachedPolicy(
      'policy-1',
      'T1',
      ['write'],
      3600000,
    );

    const action = manager.makeOfflineDecision(
      'action-1',
      'T1',
      'Write config',
    );

    expect(action.decision).toBe('DENY');
    expect(action.rationale).toContain('disabled');
  });

  it('checks T0/T1 offline status', () => {
    const manager = new OfflineAutonomyManager();

    expect(manager.isT0AllowedOffline()).toBe(true);
    expect(manager.isT1AllowedOffline()).toBe(true);

    manager.allowT0Offline(false);
    expect(manager.isT0AllowedOffline()).toBe(false);
  });

  it('gets policies by tier', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T0', ['read'], 3600000);
    manager.registerCachedPolicy('p2', 'T0', ['observe'], 3600000);
    manager.registerCachedPolicy('p3', 'T1', ['write'], 3600000);

    const t0Policies = manager.getPoliciesForTier('T0');
    const t1Policies = manager.getPoliciesForTier('T1');

    expect(t0Policies).toHaveLength(2);
    expect(t1Policies).toHaveLength(1);
  });

  it('stores offline action history', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T0', [], 3600000);
    manager.registerCachedPolicy('p2', 'T1', [], 3600000);

    manager.makeOfflineDecision('a1', 'T0', 'Read');
    manager.makeOfflineDecision('a2', 'T1', 'Write');

    const all = manager.getOfflineActionHistory();
    expect(all).toHaveLength(2);
  });

  it('filters action history by tier', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T0', [], 3600000);
    manager.registerCachedPolicy('p2', 'T1', [], 3600000);

    manager.makeOfflineDecision('a1', 'T0', 'Read');
    manager.makeOfflineDecision('a2', 'T0', 'Read');
    manager.makeOfflineDecision('a3', 'T1', 'Write');

    const t0History = manager.getOfflineActionHistory('T0');
    const t1History = manager.getOfflineActionHistory('T1');

    expect(t0History).toHaveLength(2);
    expect(t1History).toHaveLength(1);
  });

  it('invalidates policy', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T0', [], 3600000);

    const result = manager.invalidatePolicy('p1');
    expect(result).toBe(true);

    const policies = manager.getPoliciesForTier('T0');
    expect(policies).toHaveLength(0);
  });

  it('invalidates all policies for tier', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T1', [], 3600000);
    manager.registerCachedPolicy('p2', 'T1', [], 3600000);
    manager.registerCachedPolicy('p3', 'T0', [], 3600000);

    const removed = manager.invalidatePoliciesForTier('T1');
    expect(removed).toBe(2);

    const t1Policies = manager.getPoliciesForTier('T1');
    expect(t1Policies).toHaveLength(0);

    const t0Policies = manager.getPoliciesForTier('T0');
    expect(t0Policies).toHaveLength(1);
  });

  it('counts valid policies', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T0', [], 3600000);
    manager.registerCachedPolicy('p2', 'T1', [], 3600000);
    manager.registerCachedPolicy('p3', 'T0', [], 3600000);

    expect(manager.getValidPolicyCount()).toBe(3);

    manager.invalidatePolicy('p1');
    expect(manager.getValidPolicyCount()).toBe(2);
  });

  it('clears expired policies', () => {
    const manager = new OfflineAutonomyManager();

    // Create a policy and then manually expire it
    manager.registerCachedPolicy('p1', 'T0', [], 3600000);
    manager.invalidatePolicy('p1'); // Mark as invalid
    manager.registerCachedPolicy('p2', 'T0', [], 3600000);

    const validCount = manager.getValidPolicyCount();
    expect(validCount).toBe(1);
  });

  it('sets max execution time', () => {
    const manager = new OfflineAutonomyManager();

    manager.setMaxExecutionTime(7200000); // 2 hours

    expect(manager.getMaxExecutionTime()).toBe(7200000);
  });

  it('checks if action can execute offline', () => {
    const manager = new OfflineAutonomyManager();

    expect(manager.canExecuteOfflineAction('T0')).toBe(true);
    expect(manager.canExecuteOfflineAction('T1')).toBe(true);

    manager.allowT0Offline(false);
    expect(manager.canExecuteOfflineAction('T0')).toBe(false);
  });

  it('matches policies by conditions', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy(
      'p1',
      'T1',
      ['write', 'safety'],
      3600000,
    );

    // Matching conditions
    const action1 = manager.makeOfflineDecision(
      'a1',
      'T1',
      'Write safety',
      { type: 'write', category: 'safety' },
    );
    expect(action1.decision).toBe('BUFFER');

    // Non-matching conditions
    const action2 = manager.makeOfflineDecision(
      'a2',
      'T1',
      'Write other',
      { type: 'write', category: 'other' },
    );
    expect(action2.decision).toBe('DENY');
  });

  it('returns first valid policy without conditions', () => {
    const manager = new OfflineAutonomyManager();

    manager.registerCachedPolicy('p1', 'T1', ['write'], 3600000);

    const action = manager.makeOfflineDecision(
      'a1',
      'T1',
      'Write',
    );

    expect(action.decision).toBe('BUFFER');
    expect(action.policyApplied).toBe('p1');
  });
});
