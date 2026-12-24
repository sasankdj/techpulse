import { EventEmitter } from 'node:events';

/**
 * Lightweight in-process EventEmitter for SSE live execution updates & cancellation.
 * No Redis required — works out of the box on your existing Node.js service.
 */
const localBus = new EventEmitter();
localBus.setMaxListeners(100);

export function publishAutomationEvent(event) {
  localBus.emit('event', event);
}

export function publishCancelSignal(executionId) {
  localBus.emit('cancel', executionId);
}

export function subscribeAutomationEvents(listener) {
  localBus.on('event', listener);
  return () => {
    localBus.off('event', listener);
  };
}

export function subscribeCancelSignals(listener) {
  localBus.on('cancel', listener);
  return () => {
    localBus.off('cancel', listener);
  };
}
