import '@testing-library/react';

// jsdom does not implement ResizeObserver, which web components in this library
// use for responsive behavior. Provide a no-op polyfill so mounting them in the
// test environment does not throw. jsdom has no layout engine, so a real
// ResizeObserver would never fire its callback here anyway — a no-op is the
// correct stub behavior.
const noop = (): void => undefined;
globalThis.ResizeObserver ??= class {
  observe = noop;
  unobserve = noop;
  disconnect = noop;
} as unknown as typeof ResizeObserver;
