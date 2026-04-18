export type ActionTier = 'T0' | 'T1';

export interface BufferedAction {
  id: string;
  tier: ActionTier;
  description: string;
  timestamp: Date;
  result?: unknown;
  success?: boolean;
  executedLocally: boolean;
  replayed: boolean;
}

export interface BufferStats {
  totalActions: number;
  pendingReplay: number;
  succeededLocally: number;
  failedLocally: number;
  bufferedSize: number; // bytes
}

export class LocalActionBuffer {
  private buffer: BufferedAction[] = [];
  private maxBufferSize = 10 * 1024 * 1024; // 10MB default
  private maxActions = 1000; // Max 1000 actions

  recordAction(
    tier: ActionTier,
    description: string,
    executedLocally: boolean,
    result?: unknown,
    success?: boolean,
  ): BufferedAction {
    if (this.buffer.length >= this.maxActions) {
      // Remove oldest action
      this.buffer.shift();
    }

    const action: BufferedAction = {
      id: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      tier,
      description,
      timestamp: new Date(),
      result,
      success,
      executedLocally,
      replayed: false,
    };

    this.buffer.push(action);
    return action;
  }

  markReplayed(actionId: string): boolean {
    const action = this.buffer.find((a) => a.id === actionId);
    if (!action) return false;

    action.replayed = true;
    return true;
  }

  getPendingActions(): BufferedAction[] {
    return this.buffer.filter((a) => !a.replayed);
  }

  getPendingActionsByTier(tier: ActionTier): BufferedAction[] {
    return this.buffer.filter((a) => !a.replayed && a.tier === tier);
  }

  getActionById(actionId: string): BufferedAction | undefined {
    return this.buffer.find((a) => a.id === actionId);
  }

  getAllActions(): BufferedAction[] {
    return [...this.buffer];
  }

  clearReplayed(): void {
    this.buffer = this.buffer.filter((a) => !a.replayed);
  }

  getStats(): BufferStats {
    const pending = this.buffer.filter((a) => !a.replayed);
    const succeeded = this.buffer.filter((a) => a.success === true).length;
    const failed = this.buffer.filter((a) => a.success === false).length;

    const bufferedSize = JSON.stringify(this.buffer).length;

    return {
      totalActions: this.buffer.length,
      pendingReplay: pending.length,
      succeededLocally: succeeded,
      failedLocally: failed,
      bufferedSize,
    };
  }

  isBufferFull(): boolean {
    const size = JSON.stringify(this.buffer).length;
    return size >= this.maxBufferSize || this.buffer.length >= this.maxActions;
  }

  setMaxBufferSize(sizeBytes: number): void {
    this.maxBufferSize = sizeBytes;
  }

  setMaxActions(count: number): void {
    this.maxActions = count;
  }

  clear(): void {
    this.buffer = [];
  }

  getTier0Actions(): BufferedAction[] {
    return this.buffer.filter((a) => a.tier === 'T0');
  }

  getTier1Actions(): BufferedAction[] {
    return this.buffer.filter((a) => a.tier === 'T1');
  }
}
