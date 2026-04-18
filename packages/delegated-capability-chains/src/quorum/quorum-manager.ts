export type QuorumDecision = 'APPROVED' | 'REJECTED' | 'PENDING';

export interface QuorumRule {
  minAgents: number;
  diversityRequired: boolean;
  diversityTypes?: string[];
  timeoutMs: number;
}

export interface AgentVote {
  agentId: string;
  agentType: string;
  capabilityId: string;
  vote: 'yes' | 'no' | 'abstain';
  timestamp: Date;
  rationale?: string;
}

export interface QuorumRequest {
  requestId: string;
  capabilityId: string;
  requiredAgents: number;
  rule: QuorumRule;
  createdAt: Date;
  expiresAt: Date;
  votes: AgentVote[];
  decision: QuorumDecision;
  decidedAt?: Date;
}

export class QuorumManager {
  private requests = new Map<string, QuorumRequest>();

  createQuorumRequest(
    capabilityId: string,
    rule: QuorumRule,
  ): QuorumRequest {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + rule.timeoutMs);

    const request: QuorumRequest = {
      requestId: `quorum-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      capabilityId,
      requiredAgents: rule.minAgents,
      rule,
      createdAt: now,
      expiresAt,
      votes: [],
      decision: 'PENDING',
    };

    this.requests.set(request.requestId, request);
    return request;
  }

  castVote(
    requestId: string,
    agentId: string,
    agentType: string,
    vote: 'yes' | 'no' | 'abstain',
    rationale?: string,
  ): boolean {
    const request = this.requests.get(requestId);
    if (!request) return false;

    if (request.decision !== 'PENDING') {
      return false; // Quorum already decided
    }

    const now = new Date();
    if (request.expiresAt < now) {
      request.decision = 'REJECTED';
      request.decidedAt = now;
      return false; // Quorum expired
    }

    const voteRecord: AgentVote = {
      agentId,
      agentType,
      capabilityId: request.capabilityId,
      vote,
      timestamp: now,
      rationale,
    };

    request.votes.push(voteRecord);

    // Check if quorum is reached
    this._evaluateQuorum(request);

    return true;
  }

  getQuorumStatus(requestId: string): QuorumDecision {
    const request = this.requests.get(requestId);
    return request ? request.decision : 'REJECTED';
  }

  getVotes(requestId: string): AgentVote[] {
    const request = this.requests.get(requestId);
    return request ? request.votes : [];
  }

  getApprovalPercentage(requestId: string): number {
    const request = this.requests.get(requestId);
    if (!request || request.votes.length === 0) return 0;

    const approvals = request.votes.filter((v) => v.vote === 'yes').length;
    return (approvals / request.votes.length) * 100;
  }

  getRejectionPercentage(requestId: string): number {
    const request = this.requests.get(requestId);
    if (!request || request.votes.length === 0) return 0;

    const rejections = request.votes.filter((v) => v.vote === 'no').length;
    return (rejections / request.votes.length) * 100;
  }

  canExecuteCapability(requestId: string): boolean {
    const request = this.requests.get(requestId);
    return request ? request.decision === 'APPROVED' : false;
  }

  getAllRequests(): QuorumRequest[] {
    return Array.from(this.requests.values());
  }

  getPendingRequests(): QuorumRequest[] {
    return Array.from(this.requests.values()).filter(
      (r) => r.decision === 'PENDING',
    );
  }

  getRequest(requestId: string): QuorumRequest | undefined {
    return this.requests.get(requestId);
  }

  getDiversityScore(requestId: string): number {
    const request = this.requests.get(requestId);
    if (!request || request.votes.length === 0) return 0;

    const types = new Set(request.votes.map((v) => v.agentType));
    return types.size;
  }

  private _evaluateQuorum(request: QuorumRequest): void {
    const now = new Date();

    // Check if expired
    if (request.expiresAt < now && request.decision === 'PENDING') {
      request.decision = 'REJECTED';
      request.decidedAt = now;
      return;
    }

    const yesVotes = request.votes.filter((v) => v.vote === 'yes').length;
    const noVotes = request.votes.filter((v) => v.vote === 'no').length;

    // Check if minimum required votes reached
    const totalVotes = request.votes.length;
    if (totalVotes < request.requiredAgents) {
      return; // Still waiting for more votes
    }

    // Check diversity if required
    if (request.rule.diversityRequired && request.rule.diversityTypes) {
      const agentTypes = new Set(request.votes.map((v) => v.agentType));
      const requiredDiversity = request.rule.diversityTypes.length;

      let diversityMet = 0;
      for (const type of request.rule.diversityTypes) {
        if (agentTypes.has(type)) {
          diversityMet++;
        }
      }

      if (diversityMet < requiredDiversity) {
        return; // Diversity not met, keep pending
      }
    }

    // Decide based on votes
    if (noVotes > 0) {
      request.decision = 'REJECTED';
    } else if (yesVotes >= request.requiredAgents) {
      request.decision = 'APPROVED';
    }

    if (request.decision !== 'PENDING') {
      request.decidedAt = now;
    }
  }
}
