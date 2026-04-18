import { describe, it, expect } from 'vitest';
import { CapabilityDelegationChain, type CapabilityScope } from '../delegation/delegation-chain';

describe('CapabilityDelegationChain', () => {
  const defaultScope: CapabilityScope = {
    actions: ['read', 'write', 'execute'],
    resources: ['resource-1', 'resource-2'],
    maxDelegationDepth: 3,
    timeoutMs: 3600000,
  };

  it('delegates capability to another agent', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-cap-1',
      'agent-1',
      'agent-2',
      defaultScope,
      3600000,
    );

    expect(delegation.id).toBeDefined();
    expect(delegation.delegatedTo).toBe('agent-2');
    expect(delegation.delegationDepth).toBe(1);
  });

  it('attenuates capability scope on delegation', () => {
    const chain = new CapabilityDelegationChain();

    const parent = chain.delegate(
      'orig-cap-1',
      'agent-1',
      'agent-2',
      defaultScope,
      3600000,
    );

    const attenuated: CapabilityScope = {
      actions: ['read'], // Subset of parent
      resources: ['resource-1'],
      maxDelegationDepth: 2,
      timeoutMs: 3600000,
    };

    const child = chain.delegate(
      'orig-cap-1',
      'agent-2',
      'agent-3',
      attenuated,
      3600000,
      parent,
    );

    expect(child.delegationDepth).toBe(2);
    expect(child.scope.actions).toHaveLength(1);
  });

  it('prevents over-delegation beyond max depth', () => {
    const chain = new CapabilityDelegationChain();

    const scope: CapabilityScope = {
      ...defaultScope,
      maxDelegationDepth: 1,
    };

    const parent = chain.delegate('orig-1', 'a1', 'a2', scope, 3600000);

    expect(() => {
      chain.delegate('orig-1', 'a2', 'a3', defaultScope, 3600000, parent);
    }).toThrow('max depth');
  });

  it('prevents delegating with expanded scope', () => {
    const chain = new CapabilityDelegationChain();

    const parent = chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);

    const expanded: CapabilityScope = {
      actions: ['read', 'write', 'execute', 'delete'], // More than parent
      resources: defaultScope.resources,
      maxDelegationDepth: 3,
      timeoutMs: 3600000,
    };

    expect(() => {
      chain.delegate('orig-1', 'a2', 'a3', expanded, 3600000, parent);
    }).toThrow('scope must be subset');
  });

  it('records handoff receipt', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-1',
      'agent-1',
      'agent-2',
      defaultScope,
      3600000,
    );

    const receipt = chain.recordHandoff(
      delegation.id,
      'agent-1',
      'agent-2',
      'read-resource',
      { value: 42 },
    );

    expect(receipt.receiptId).toBeDefined();
    expect(receipt.fromAgent).toBe('agent-1');
  });

  it('tracks handoff history', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-1',
      'agent-1',
      'agent-2',
      defaultScope,
      3600000,
    );

    chain.recordHandoff(delegation.id, 'a1', 'a2', 'action-1');
    chain.recordHandoff(delegation.id, 'a2', 'a3', 'action-2');

    const history = chain.getHandoffHistory(delegation.id);
    expect(history).toHaveLength(2);
  });

  it('verifies capability validity', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-1',
      'a1',
      'a2',
      defaultScope,
      3600000,
    );

    expect(chain.verifyCapability(delegation.id)).toBe(true);
  });

  it('revokes capability', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-1',
      'a1',
      'a2',
      defaultScope,
      3600000,
    );

    const result = chain.revokeCapability(delegation.id);
    expect(result).toBe(true);
    expect(chain.verifyCapability(delegation.id)).toBe(false);
  });

  it('retrieves delegation by ID', () => {
    const chain = new CapabilityDelegationChain();

    const delegation = chain.delegate(
      'orig-1',
      'a1',
      'a2',
      defaultScope,
      3600000,
    );

    const retrieved = chain.getDelegation(delegation.id);
    expect(retrieved?.id).toBe(delegation.id);
    expect(retrieved?.delegatedTo).toBe('a2');
  });

  it('lists all delegations', () => {
    const chain = new CapabilityDelegationChain();

    chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);
    chain.delegate('orig-2', 'a1', 'a3', defaultScope, 3600000);
    chain.delegate('orig-3', 'a2', 'a4', defaultScope, 3600000);

    const all = chain.getAllDelegations();
    expect(all).toHaveLength(3);
  });

  it('returns chain hash', () => {
    const chain = new CapabilityDelegationChain();

    chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);

    const hash = chain.getChainHash();
    expect(hash).toBeDefined();
    expect(hash).not.toBe('0');
  });

  it('verifies chain integrity', () => {
    const chain = new CapabilityDelegationChain();

    chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);
    chain.delegate('orig-2', 'a2', 'a3', defaultScope, 3600000);

    expect(chain.verifyChainIntegrity()).toBe(true);
  });

  it('attenuates capability with subset scope', () => {
    const chain = new CapabilityDelegationChain();

    const original = chain.delegate(
      'orig-1',
      'a1',
      'a2',
      defaultScope,
      3600000,
    );

    const reduced: CapabilityScope = {
      actions: ['read'],
      resources: ['resource-1'],
      maxDelegationDepth: 2,
      timeoutMs: 3600000,
    };

    const attenuated = chain.attenuateCapability(original.id, reduced);

    expect(attenuated).not.toBeNull();
    expect(attenuated!.scope.actions).toHaveLength(1);
    expect(attenuated!.delegationDepth).toBe(2);
  });

  it('prevents attenuation with expanded scope', () => {
    const chain = new CapabilityDelegationChain();

    const scope: CapabilityScope = {
      actions: ['read'],
      resources: ['resource-1'],
      maxDelegationDepth: 3,
      timeoutMs: 3600000,
    };

    const original = chain.delegate('orig-1', 'a1', 'a2', scope, 3600000);

    const expanded: CapabilityScope = {
      actions: ['read', 'write'],
      resources: ['resource-1'],
      maxDelegationDepth: 3,
      timeoutMs: 3600000,
    };

    expect(() => {
      chain.attenuateCapability(original.id, expanded);
    }).toThrow('subset');
  });

  it('lists all handoffs', () => {
    const chain = new CapabilityDelegationChain();

    const d1 = chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);
    const d2 = chain.delegate('orig-2', 'a1', 'a3', defaultScope, 3600000);

    chain.recordHandoff(d1.id, 'a1', 'a2', 'act-1');
    chain.recordHandoff(d2.id, 'a1', 'a3', 'act-2');

    const all = chain.getAllHandoffs();
    expect(all).toHaveLength(2);
  });

  it('tracks delegation depth correctly', () => {
    const chain = new CapabilityDelegationChain();

    const d1 = chain.delegate('orig', 'a1', 'a2', defaultScope, 3600000);
    const d2 = chain.delegate('orig', 'a2', 'a3', defaultScope, 3600000, d1);
    const d3 = chain.delegate('orig', 'a3', 'a4', defaultScope, 3600000, d2);

    expect(d1.delegationDepth).toBe(1);
    expect(d2.delegationDepth).toBe(2);
    expect(d3.delegationDepth).toBe(3);
  });

  it('maintains consistent scope hashing', () => {
    const chain = new CapabilityDelegationChain();

    const d1 = chain.delegate('orig-1', 'a1', 'a2', defaultScope, 3600000);
    const d2 = chain.delegate('orig-2', 'a1', 'a2', defaultScope, 3600000);

    expect(d1.scopeHash).toBe(d2.scopeHash); // Same scope = same hash
  });
});
