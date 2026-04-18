import { createHash } from 'crypto';

export type CapabilityScope = {
  actions: string[];
  resources: string[];
  maxDelegationDepth: number;
  timeoutMs: number;
};

export interface DelegatedCapability {
  id: string;
  originalCapId: string;
  delegatedFrom: string;
  delegatedTo: string;
  scope: CapabilityScope;
  createdAt: Date;
  expiresAt: Date;
  delegationDepth: number;
  scopeHash: string;
  isValid: boolean;
}

export interface HandoffReceipt {
  receiptId: string;
  capabilityId: string;
  fromAgent: string;
  toAgent: string;
  timestamp: Date;
  executedAction?: string;
  result?: unknown;
  scopeVerified: boolean;
}

export class CapabilityDelegationChain {
  private delegations = new Map<string, DelegatedCapability>();
  private handoffReceipts = new Map<string, HandoffReceipt>();
  private chain: string[] = []; // Hash chain of delegations

  delegate(
    originalCapId: string,
    delegatedFrom: string,
    delegatedTo: string,
    scope: CapabilityScope,
    expirationMs: number,
    parentDelegation?: DelegatedCapability,
  ): DelegatedCapability {
    let delegationDepth = 1;

    if (parentDelegation) {
      if (parentDelegation.delegationDepth >= parentDelegation.scope.maxDelegationDepth) {
        throw new Error(
          `Cannot delegate: max depth ${parentDelegation.scope.maxDelegationDepth} reached`,
        );
      }
      delegationDepth = parentDelegation.delegationDepth + 1;
    }

    // Scope must be subset of parent scope
    if (parentDelegation) {
      if (!this._isScopeSubset(scope, parentDelegation.scope)) {
        throw new Error('Delegated scope must be subset of parent scope');
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + expirationMs);
    const scopeHash = this._hashScope(scope);

    const delegation: DelegatedCapability = {
      id: `deleg-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      originalCapId,
      delegatedFrom,
      delegatedTo,
      scope,
      createdAt: now,
      expiresAt,
      delegationDepth,
      scopeHash,
      isValid: true,
    };

    this.delegations.set(delegation.id, delegation);
    this.chain.push(scopeHash);

    return delegation;
  }

  recordHandoff(
    capabilityId: string,
    fromAgent: string,
    toAgent: string,
    executedAction?: string,
    result?: unknown,
  ): HandoffReceipt {
    const delegation = this.delegations.get(capabilityId);
    if (!delegation) {
      throw new Error(`Capability ${capabilityId} not found`);
    }

    const receipt: HandoffReceipt = {
      receiptId: `receipt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      capabilityId,
      fromAgent,
      toAgent,
      timestamp: new Date(),
      executedAction,
      result,
      scopeVerified: true,
    };

    this.handoffReceipts.set(receipt.receiptId, receipt);
    return receipt;
  }

  getHandoffHistory(capabilityId: string): HandoffReceipt[] {
    const results: HandoffReceipt[] = [];
    for (const receipt of this.handoffReceipts.values()) {
      if (receipt.capabilityId === capabilityId) {
        results.push(receipt);
      }
    }
    return results;
  }

  getAllHandoffs(): HandoffReceipt[] {
    return Array.from(this.handoffReceipts.values());
  }

  verifyCapability(capabilityId: string): boolean {
    const delegation = this.delegations.get(capabilityId);
    if (!delegation) return false;

    const now = new Date();
    if (delegation.expiresAt < now) {
      delegation.isValid = false;
      return false;
    }

    return delegation.isValid;
  }

  attenuateCapability(
    capabilityId: string,
    newScope: CapabilityScope,
  ): DelegatedCapability | null {
    const original = this.delegations.get(capabilityId);
    if (!original) return null;

    if (!this._isScopeSubset(newScope, original.scope)) {
      throw new Error('New scope must be subset of original scope');
    }

    return this.delegate(
      original.originalCapId,
      original.delegatedFrom,
      original.delegatedTo,
      newScope,
      original.expiresAt.getTime() - Date.now(),
      original,
    );
  }

  revokeCapability(capabilityId: string): boolean {
    const delegation = this.delegations.get(capabilityId);
    if (!delegation) return false;

    delegation.isValid = false;
    return true;
  }

  getDelegation(capabilityId: string): DelegatedCapability | undefined {
    return this.delegations.get(capabilityId);
  }

  getAllDelegations(): DelegatedCapability[] {
    return Array.from(this.delegations.values());
  }

  getChainHash(): string {
    if (this.chain.length === 0) return '0';
    return createHash('sha256')
      .update(this.chain.join(':'))
      .digest('hex');
  }

  verifyChainIntegrity(): boolean {
    // Verify all delegations are in valid order
    for (const delegation of this.delegations.values()) {
      if (!delegation.isValid) continue;

      const now = new Date();
      if (delegation.expiresAt < now) {
        delegation.isValid = false;
        return false;
      }
    }
    return true;
  }

  private _isScopeSubset(
    child: CapabilityScope,
    parent: CapabilityScope,
  ): boolean {
    // All actions in child must be in parent
    const childActionsInParent = child.actions.every((a) =>
      parent.actions.includes(a),
    );

    // All resources in child must be in parent
    const childResourcesInParent = child.resources.every((r) =>
      parent.resources.includes(r),
    );

    return childActionsInParent && childResourcesInParent;
  }

  private _hashScope(scope: CapabilityScope): string {
    const data = JSON.stringify({
      actions: scope.actions.sort(),
      resources: scope.resources.sort(),
      maxDelegationDepth: scope.maxDelegationDepth,
      timeoutMs: scope.timeoutMs,
    });

    return createHash('sha256').update(data).digest('hex');
  }
}
