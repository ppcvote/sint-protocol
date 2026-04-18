import { describe, it, expect } from 'vitest';
import { LocalActionBuffer } from '../buffer/local-action-buffer';

describe('LocalActionBuffer', () => {
  it('records T0 action', () => {
    const buffer = new LocalActionBuffer();

    const action = buffer.recordAction(
      'T0',
      'Read sensor',
      true,
      { sensorId: 1, value: 25 },
      true,
    );

    expect(action.id).toBeDefined();
    expect(action.tier).toBe('T0');
    expect(action.executedLocally).toBe(true);
    expect(action.replayed).toBe(false);
  });

  it('records T1 action', () => {
    const buffer = new LocalActionBuffer();

    const action = buffer.recordAction(
      'T1',
      'Write config',
      false,
      null,
      undefined,
    );

    expect(action.tier).toBe('T1');
    expect(action.executedLocally).toBe(false);
  });

  it('retrieves action by ID', () => {
    const buffer = new LocalActionBuffer();

    const action1 = buffer.recordAction('T0', 'Read 1', true, {}, true);
    const action2 = buffer.recordAction('T1', 'Write 1', false, null, false);

    const retrieved = buffer.getActionById(action1.id);
    expect(retrieved?.id).toBe(action1.id);
    expect(retrieved?.tier).toBe('T0');
  });

  it('marks action as replayed', () => {
    const buffer = new LocalActionBuffer();

    const action = buffer.recordAction('T0', 'Read', true, {}, true);

    const marked = buffer.markReplayed(action.id);
    expect(marked).toBe(true);
    expect(action.replayed).toBe(true);
  });

  it('gets pending actions', () => {
    const buffer = new LocalActionBuffer();

    buffer.recordAction('T0', 'Read 1', true, {}, true);
    buffer.recordAction('T1', 'Write 1', false, null, false);
    const action3 = buffer.recordAction('T0', 'Read 2', true, {}, true);

    buffer.markReplayed(action3.id);

    const pending = buffer.getPendingActions();
    expect(pending).toHaveLength(2);
  });

  it('filters by tier', () => {
    const buffer = new LocalActionBuffer();

    buffer.recordAction('T0', 'Read 1', true, {}, true);
    buffer.recordAction('T0', 'Read 2', true, {}, true);
    buffer.recordAction('T1', 'Write 1', false, null, false);

    const t0Actions = buffer.getTier0Actions();
    const t1Actions = buffer.getTier1Actions();

    expect(t0Actions).toHaveLength(2);
    expect(t1Actions).toHaveLength(1);
  });

  it('gets pending by tier', () => {
    const buffer = new LocalActionBuffer();

    const t0Action = buffer.recordAction('T0', 'Read', true, {}, true);
    const t1Action = buffer.recordAction('T1', 'Write', false, null, false);

    buffer.markReplayed(t0Action.id);

    const pendingT0 = buffer.getPendingActionsByTier('T0');
    const pendingT1 = buffer.getPendingActionsByTier('T1');

    expect(pendingT0).toHaveLength(0);
    expect(pendingT1).toHaveLength(1);
  });

  it('calculates buffer stats', () => {
    const buffer = new LocalActionBuffer();

    buffer.recordAction('T0', 'Read 1', true, { val: 1 }, true);
    buffer.recordAction('T0', 'Read 2', true, { val: 2 }, false);
    buffer.recordAction('T1', 'Write 1', false, null, true);

    const stats = buffer.getStats();

    expect(stats.totalActions).toBe(3);
    expect(stats.succeededLocally).toBe(2);
    expect(stats.failedLocally).toBe(1);
  });

  it('detects full buffer', () => {
    const buffer = new LocalActionBuffer();
    buffer.setMaxActions(2);

    buffer.recordAction('T0', 'Read 1', true, {}, true);
    buffer.recordAction('T0', 'Read 2', true, {}, true);

    expect(buffer.isBufferFull()).toBe(true);
  });

  it('auto-removes oldest on overflow', () => {
    const buffer = new LocalActionBuffer();
    buffer.setMaxActions(2);

    const action1 = buffer.recordAction('T0', 'Read 1', true, {}, true);
    buffer.recordAction('T0', 'Read 2', true, {}, true);
    buffer.recordAction('T0', 'Read 3', true, {}, true); // Triggers removal

    const all = buffer.getAllActions();
    expect(all).toHaveLength(2);
    expect(all.find((a) => a.id === action1.id)).toBeUndefined();
  });

  it('clears replayed actions', () => {
    const buffer = new LocalActionBuffer();

    const action1 = buffer.recordAction('T0', 'Read 1', true, {}, true);
    const action2 = buffer.recordAction('T1', 'Write 1', false, null, false);

    buffer.markReplayed(action1.id);
    buffer.clearReplayed();

    const all = buffer.getAllActions();
    expect(all).toHaveLength(1);
    expect(all[0]!.id).toBe(action2.id);
  });

  it('clears all actions', () => {
    const buffer = new LocalActionBuffer();

    buffer.recordAction('T0', 'Read 1', true, {}, true);
    buffer.recordAction('T1', 'Write 1', false, null, false);

    buffer.clear();

    expect(buffer.getStats().totalActions).toBe(0);
  });

  it('sets custom buffer size limit', () => {
    const buffer = new LocalActionBuffer();
    buffer.setMaxBufferSize(1000);

    const action = buffer.recordAction('T0', 'Read', true, { data: 'x'.repeat(500) }, true);
    expect(action.id).toBeDefined();
  });

  it('stores action results', () => {
    const buffer = new LocalActionBuffer();

    const result = { position: { x: 10, y: 20 }, status: 'ok' };
    const action = buffer.recordAction(
      'T0',
      'Get position',
      true,
      result,
      true,
    );

    expect(action.result).toEqual(result);
  });

  it('tracks execution status', () => {
    const buffer = new LocalActionBuffer();

    const localAction = buffer.recordAction('T0', 'Read local', true, {}, true);
    const remoteAction = buffer.recordAction('T1', 'Write remote', false, null, false);

    expect(localAction.executedLocally).toBe(true);
    expect(remoteAction.executedLocally).toBe(false);
  });
});
