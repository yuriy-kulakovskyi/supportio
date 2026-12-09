import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';

describe('InboundMessageRegistry', () => {
  const handler = () => Promise.resolve();

  it('finds the handler registered for a type', () => {
    const registry = new InboundMessageRegistry();
    registry.register('call.recorded', handler);

    expect(registry.handlerFor('call.recorded')).toBe(handler);
    expect(registry.handlerFor('call.other')).toBeUndefined();
  });

  it('refuses a second handler for the same type', () => {
    const registry = new InboundMessageRegistry();
    registry.register('call.recorded', handler);

    expect(() => registry.register('call.recorded', handler)).toThrow(
      'call.recorded',
    );
  });
});
