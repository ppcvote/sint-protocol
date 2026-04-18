import { describe, it, expect } from 'vitest';
import { QuorumManager, type QuorumRule } from '../quorum/quorum-manager';

describe('QuorumManager', () => {
  const defaultRule: QuorumRule = {
    minAgents: 3,
    diversityRequired: false,
    timeoutMs: 3600000,
  };

  it('creates quorum request', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    expect(request.requestId).toBeDefined();
    expect(request.capabilityId).toBe('cap-1');
    expect(request.decision).toBe('PENDING');
  });

  it('casts vote on quorum', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    const result = manager.castVote(
      request.requestId,
      'agent-1',
      'validator',
      'yes',
      'Approved',
    );

    expect(result).toBe(true);
    expect(manager.getVotes(request.requestId)).toHaveLength(1);
  });

  it('rejects with any no vote', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'yes');
    manager.castVote(request.requestId, 'a3', 'validator', 'no');

    expect(manager.getQuorumStatus(request.requestId)).toBe('REJECTED');
  });

  it('approves with unanimous yes votes', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'yes');
    manager.castVote(request.requestId, 'a3', 'validator', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('APPROVED');
  });

  it('allows abstain votes', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'abstain');
    manager.castVote(request.requestId, 'a3', 'validator', 'yes');
    manager.castVote(request.requestId, 'a4', 'validator', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('APPROVED');
  });

  it('requires minimum agent count', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('PENDING');

    manager.castVote(request.requestId, 'a3', 'validator', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('APPROVED');
  });

  it('enforces diversity requirement', () => {
    const manager = new QuorumManager();

    const rule: QuorumRule = {
      minAgents: 3,
      diversityRequired: true,
      diversityTypes: ['validator', 'auditor', 'observer'],
      timeoutMs: 3600000,
    };

    const request = manager.createQuorumRequest('cap-1', rule);

    // Only validators and auditors
    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'auditor', 'yes');
    manager.castVote(request.requestId, 'a3', 'validator', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('PENDING');

    // Add observer
    manager.castVote(request.requestId, 'a4', 'observer', 'yes');

    expect(manager.getQuorumStatus(request.requestId)).toBe('APPROVED');
  });

  it('calculates approval percentage', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', {
      minAgents: 2,
      diversityRequired: false,
      timeoutMs: 3600000,
    });

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'no');

    const approval = manager.getApprovalPercentage(request.requestId);
    expect(approval).toBe(50);
  });

  it('calculates rejection percentage', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', {
      minAgents: 2,
      diversityRequired: false,
      timeoutMs: 3600000,
    });

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'no');
    // Third vote is rejected since decision already made

    const rejection = manager.getRejectionPercentage(request.requestId);
    expect(rejection).toBe(50); // 1 no out of 2 total votes
  });

  it('prevents votes on non-existent request', () => {
    const manager = new QuorumManager();

    const result = manager.castVote('fake-id', 'a1', 'validator', 'yes');
    expect(result).toBe(false);
  });

  it('prevents votes after decision', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'yes');
    manager.castVote(request.requestId, 'a3', 'validator', 'no');

    // Should already be rejected
    const result = manager.castVote(
      request.requestId,
      'a4',
      'validator',
      'yes',
    );
    expect(result).toBe(false);
  });

  it('lists all requests', () => {
    const manager = new QuorumManager();

    manager.createQuorumRequest('cap-1', defaultRule);
    manager.createQuorumRequest('cap-2', defaultRule);
    manager.createQuorumRequest('cap-3', defaultRule);

    const all = manager.getAllRequests();
    expect(all).toHaveLength(3);
  });

  it('filters pending requests', () => {
    const manager = new QuorumManager();

    const r1 = manager.createQuorumRequest('cap-1', defaultRule);
    const r2 = manager.createQuorumRequest('cap-2', defaultRule);

    // Complete r1 with rejection
    manager.castVote(r1.requestId, 'a1', 'validator', 'yes');
    manager.castVote(r1.requestId, 'a2', 'validator', 'yes');
    manager.castVote(r1.requestId, 'a3', 'validator', 'no');

    const pending = manager.getPendingRequests();
    expect(pending).toHaveLength(1);
    expect(pending[0]!.capabilityId).toBe('cap-2');
  });

  it('retrieves request by ID', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    const retrieved = manager.getRequest(request.requestId);
    expect(retrieved?.capabilityId).toBe('cap-1');
  });

  it('calculates diversity score', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'auditor', 'yes');
    manager.castVote(request.requestId, 'a3', 'observer', 'yes');

    const diversity = manager.getDiversityScore(request.requestId);
    expect(diversity).toBe(3);
  });

  it('stores vote rationale', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(
      request.requestId,
      'a1',
      'validator',
      'yes',
      'Passed security check',
    );

    const votes = manager.getVotes(request.requestId);
    expect(votes[0]!.rationale).toBe('Passed security check');
  });

  it('can execute capability when approved', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');
    manager.castVote(request.requestId, 'a2', 'validator', 'yes');
    manager.castVote(request.requestId, 'a3', 'validator', 'yes');

    expect(manager.canExecuteCapability(request.requestId)).toBe(true);
  });

  it('cannot execute when rejected', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'no');

    expect(manager.canExecuteCapability(request.requestId)).toBe(false);
  });

  it('cannot execute when pending', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');

    expect(manager.canExecuteCapability(request.requestId)).toBe(false);
  });

  it('records vote timestamps', () => {
    const manager = new QuorumManager();

    const request = manager.createQuorumRequest('cap-1', defaultRule);

    manager.castVote(request.requestId, 'a1', 'validator', 'yes');

    const votes = manager.getVotes(request.requestId);
    expect(votes[0]!.timestamp).toBeInstanceOf(Date);
  });
});
