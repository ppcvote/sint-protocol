import { describe, it, expect, beforeEach } from 'vitest';
import { ConnectivityMonitor } from '../fallback/connectivity-monitor';

describe('ConnectivityMonitor', () => {
  let monitor: ConnectivityMonitor;

  beforeEach(() => {
    monitor = new ConnectivityMonitor();
  });

  it('initializes as online', () => {
    expect(monitor.getStatus()).toBe('online');
    expect(monitor.isOnline()).toBe(true);
  });

  it('records successful ping', () => {
    monitor.recordPing(100, true);

    expect(monitor.isOnline()).toBe(true);
    const metrics = monitor.getMetrics();
    expect(metrics.averageLatencyMs).toBe(100);
  });

  it('transitions to degraded on high latency', () => {
    monitor.recordPing(6000, true); // Exceeds 5s threshold

    expect(monitor.isDegraded()).toBe(true);
  });

  it('transitions to offline on repeated failures', () => {
    monitor.recordPing(100, false);
    expect(monitor.getStatus()).toBe('degraded');

    monitor.recordPing(100, false);
    expect(monitor.getStatus()).toBe('degraded');

    monitor.recordPing(100, false); // 3rd failure
    expect(monitor.isOffline()).toBe(true);
  });

  it('recovers to online from offline', () => {
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    expect(monitor.isOffline()).toBe(true);

    monitor.recordPing(100, true); // Recovery
    expect(monitor.isOnline()).toBe(true);
  });

  it('allows T0 always', () => {
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);

    expect(monitor.canExecuteT0()).toBe(true); // Even when offline
  });

  it('allows T1 when online or degraded', () => {
    expect(monitor.canExecuteT1()).toBe(true); // Online

    monitor.recordPing(6000, true); // Degraded
    expect(monitor.canExecuteT1()).toBe(true);

    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false); // Offline
    expect(monitor.canExecuteT1()).toBe(false);
  });

  it('tracks latency history', () => {
    monitor.recordPing(100, true);
    monitor.recordPing(200, true);
    monitor.recordPing(150, true);

    const metrics = monitor.getMetrics();
    expect(metrics.averageLatencyMs).toBeCloseTo(150); // (100 + 200 + 150) / 3
  });

  it('tracks downtime duration', () => {
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);

    const metrics = monitor.getMetrics();
    expect(metrics.downtimeDurationMs).toBeGreaterThanOrEqual(0);
  });

  it('notifies listeners of status changes', () => {
    const events: string[] = [];

    monitor.subscribe((event) => {
      events.push(event.status);
    });

    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);

    expect(events).toContain('degraded');
    expect(events).toContain('offline');
  });

  it('unsubscribes listeners', () => {
    const events: string[] = [];

    const listener = (event: any) => {
      events.push(event.status);
    };

    monitor.subscribe(listener);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);

    const eventCount = events.length;

    monitor.unsubscribe(listener);
    monitor.recordPing(100, true); // Back online

    expect(events.length).toBe(eventCount); // No new events
  });

  it('sets custom max latency', () => {
    monitor.setMaxLatency(1000);
    monitor.recordPing(800, true);

    expect(monitor.isOnline()).toBe(true);

    monitor.recordPing(1100, true);
    expect(monitor.isDegraded()).toBe(true);
  });

  it('sets custom max failures threshold', () => {
    monitor.setMaxFailures(2);

    monitor.recordPing(100, false);
    expect(monitor.isDegraded()).toBe(true);

    monitor.recordPing(100, false); // 2nd failure triggers offline
    expect(monitor.isOffline()).toBe(true);
  });

  it('resets state', () => {
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);
    monitor.recordPing(100, false);

    expect(monitor.isOffline()).toBe(true);

    monitor.reset();

    expect(monitor.isOnline()).toBe(true);
    expect(monitor.getAverageLatency()).toBe(0);
  });

  it('calculates average latency', () => {
    monitor.recordPing(100, true);
    monitor.recordPing(200, true);
    monitor.recordPing(300, true);

    expect(monitor.getAverageLatency()).toBeCloseTo(200);
  });

  it('provides connectivity metrics', () => {
    monitor.recordPing(150, true);

    const metrics = monitor.getMetrics();

    expect(metrics.currentStatus).toBe('online');
    expect(metrics.averageLatencyMs).toBe(150);
    expect(metrics.packetLossPercent).toBe(0);
  });

  it('resets ping counter on success', () => {
    monitor.recordPing(100, false); // Failure 1
    monitor.recordPing(100, false); // Failure 2
    monitor.recordPing(100, true); // Success, resets counter

    monitor.recordPing(100, false); // Failure 1 again
    expect(monitor.isDegraded()).toBe(true); // Only 1 failure
  });
});
