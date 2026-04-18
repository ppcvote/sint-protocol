export type ConnectivityStatus = 'online' | 'degraded' | 'offline';

export interface ConnectivityEvent {
  status: ConnectivityStatus;
  timestamp: Date;
  latencyMs?: number;
  errorMessage?: string;
}

export interface ConnectivityMetrics {
  currentStatus: ConnectivityStatus;
  lastSuccessfulPingMs: Date;
  averageLatencyMs: number;
  packetLossPercent: number;
  downtimeDurationMs: number;
}

export class ConnectivityMonitor {
  private status: ConnectivityStatus = 'online';
  private lastPingMs = Date.now();
  private downtimeStartMs: number | null = null;
  private latencyHistory: number[] = [];
  private pingFailureCount = 0;
  private maxLatencyMs = 5000; // 5s threshold for degraded
  private maxFailures = 3; // 3 consecutive failures = offline

  private listeners: ((event: ConnectivityEvent) => void)[] = [];

  recordPing(latencyMs: number, success: boolean): void {
    const now = Date.now();

    if (success) {
      this.latencyHistory.push(latencyMs);
      if (this.latencyHistory.length > 100) {
        this.latencyHistory.shift();
      }

      this.pingFailureCount = 0;
      this.lastPingMs = now;

      // Transition from offline/degraded to online
      if (this.status !== 'online') {
        const wasOffline = this.status === 'offline';
        this.setStatus('online');

        if (wasOffline && this.downtimeStartMs) {
          const downtimeDurationMs = now - this.downtimeStartMs;
          this._notifyListeners({
            status: 'online',
            timestamp: new Date(),
            latencyMs,
          });
          this.downtimeStartMs = null;
        }
      } else if (latencyMs > this.maxLatencyMs) {
        this.setStatus('degraded');
      }
    } else {
      this.pingFailureCount++;

      if (this.pingFailureCount >= this.maxFailures) {
        this.setStatus('offline');
      } else if (this.status === 'online') {
        this.setStatus('degraded');
      }
    }
  }

  getStatus(): ConnectivityStatus {
    return this.status;
  }

  getMetrics(): ConnectivityMetrics {
    const avgLatency =
      this.latencyHistory.length > 0
        ? this.latencyHistory.reduce((a, b) => a + b, 0) /
          this.latencyHistory.length
        : 0;

    const downtime =
      this.downtimeStartMs !== null
        ? Date.now() - this.downtimeStartMs
        : 0;

    return {
      currentStatus: this.status,
      lastSuccessfulPingMs: new Date(this.lastPingMs),
      averageLatencyMs: avgLatency,
      packetLossPercent: this.pingFailureCount / this.maxFailures * 100,
      downtimeDurationMs: downtime,
    };
  }

  isOnline(): boolean {
    return this.status === 'online';
  }

  isDegraded(): boolean {
    return this.status === 'degraded';
  }

  isOffline(): boolean {
    return this.status === 'offline';
  }

  canExecuteT0(): boolean {
    // T0 can always execute (read-only)
    return true;
  }

  canExecuteT1(): boolean {
    // T1 can execute if online or degraded (with buffering)
    return this.status !== 'offline';
  }

  setMaxLatency(ms: number): void {
    this.maxLatencyMs = ms;
  }

  setMaxFailures(count: number): void {
    this.maxFailures = count;
  }

  subscribe(listener: (event: ConnectivityEvent) => void): void {
    this.listeners.push(listener);
  }

  unsubscribe(listener: (event: ConnectivityEvent) => void): void {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }

  private setStatus(newStatus: ConnectivityStatus): void {
    if (newStatus === this.status) return;

    const oldStatus = this.status;
    this.status = newStatus;

    if (newStatus === 'offline' && !this.downtimeStartMs) {
      this.downtimeStartMs = Date.now();
    }

    this._notifyListeners({
      status: newStatus,
      timestamp: new Date(),
      errorMessage: newStatus === 'offline' 
        ? `Connectivity lost after ${this.pingFailureCount} failures`
        : undefined,
    });
  }

  private _notifyListeners(event: ConnectivityEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  reset(): void {
    this.status = 'online';
    this.lastPingMs = Date.now();
    this.downtimeStartMs = null;
    this.latencyHistory = [];
    this.pingFailureCount = 0;
  }

  getAverageLatency(): number {
    if (this.latencyHistory.length === 0) return 0;
    return (
      this.latencyHistory.reduce((a, b) => a + b, 0) /
      this.latencyHistory.length
    );
  }
}
