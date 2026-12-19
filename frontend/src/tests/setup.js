import '@testing-library/jest-dom'

// Mock pour ResizeObserver requis par Recharts sous l'environnement jsdom
global.ResizeObserver = class ResizeObserver {
  constructor(cb) {
    this.cb = cb
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Node 26 peut masquer le stockage fourni par jsdom.
if (!globalThis.localStorage) {
  const entries = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, String(value)),
      removeItem: (key) => entries.delete(key),
      clear: () => entries.clear(),
    },
  })
}
