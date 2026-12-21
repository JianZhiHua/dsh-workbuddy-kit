/**
 * Tests for the browser half.
 *
 * `client.js` is not an ES module: it is a classic script that hands a factory to
 * `window.__ModuleLoader__`. Evaluating it in a `node:vm` sandbox with a stubbed
 * React is therefore the closest thing to what the page does, and it catches the
 * mistakes a syntax check cannot: a wrong module id, a `require` of something
 * other than React, a slot registration with the wrong key or id, and a component
 * that throws on mount.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { test } from 'node:test'

/** A minimal React whose hooks record instead of scheduling. */
function fakeReact() {
  const effects = []
  return {
    effects,
    React: {
      createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
      useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
      useEffect: (callback) => effects.push(callback),
      useLayoutEffect: (callback) => effects.push(callback),
      useInsertionEffect: (callback) => effects.push(callback),
      useMemo: (factory) => factory(),
      useCallback: (callback) => callback,
      useRef: (value) => ({ current: value }),
      useContext: () => ({}),
      useReducer: (reducer, initial) => [initial, () => {}],
      useSyncExternalStore: () => undefined,
      useId: () => 'test-id',
      memo: (component) => component,
      Fragment: 'Fragment',
      createContext: () => ({ Provider: 'Provider', Consumer: 'Consumer' })
    }
  }
}

/** Evaluate client.js with stubbed browser globals. */
function loadClient(options = {}) {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const registrations = []
  const slots = []
  const dictionaries = []
  const cleanups = []
  const headChildren = []
  let spec
  const documentStub = {
    createElement: (tag) => {
      const node = {
        tagName: String(tag || '').toUpperCase(),
        id: '',
        textContent: '',
        click: () => {},
        remove: () => {
          const idx = headChildren.indexOf(node)
          if (idx !== -1) headChildren.splice(idx, 1)
        },
        style: {}
      }
      return node
    },
    body: { appendChild: () => {} }
  }
  if (options.withHead) {
    documentStub.head = {
      appendChild: (node) => {
        headChildren.push(node)
      }
    }
    documentStub.getElementById = (id) => headChildren.find((node) => node.id === id) ?? null
  }
  const sandbox = {
    console,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} },
    Blob: class Blob {},
    document: documentStub,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    window: { __ModuleLoader__: { load: (value) => { spec = value } } }
  }
  sandbox.globalThis = sandbox
  createContext(sandbox)
  runInContext(source, sandbox, { filename: 'client.js' })

  assert.ok(spec, 'client.js must call window.__ModuleLoader__.load')
  assert.equal(spec.id, 'dsh-workbuddy-kit', 'the module id must be the package name')

  const requirable = []
  const react = fakeReact()
  const module = spec.factory((name) => {
    requirable.push(name)
    if (name !== 'react') throw new Error(`client.js required ${name}; only react is available in the page`)
    return react.React
  })
  assert.deepEqual(requirable, ['react'], 'the factory may require react and nothing else')

  assert.equal(typeof module.apply, 'function', 'the module must export apply()')
  const ctx = {
    locale: {
      register(namespace, table) {
        dictionaries.push({ namespace, table })
        return () => {}
      }
    },
    slots: {
      inject(slot, factory) {
        slots.push(slot)
        const dispose = factory()
        if (typeof dispose !== 'function') throw new Error(`slots.inject(${slot}) must return a disposer`)
        return dispose
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      }
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return () => dispose?.()
    }
  }
  module.apply(ctx)
  return { registrations, slots, dictionaries, react, cleanups, headChildren }
}

test('registers one locale dictionary covering zh and en', () => {
  const { dictionaries } = loadClient()
  assert.equal(dictionaries.length, 1)
  assert.equal(dictionaries[0].namespace, 'workbuddy-kit')
  const table = dictionaries[0].table
  assert.ok(table.zh && table.en)
  for (const key of Object.keys(table.en)) {
    assert.ok(key in table.zh, `zh is missing “${key}”`)
  }
  for (const key of Object.keys(table.zh)) {
    assert.ok(key in table.en, `en is missing “${key}”`)
  }
})

test('registers the bundle card and the model-menu row in the expected slots', () => {
  const { registrations, slots } = loadClient()
  assert.deepEqual(slots.sort(), [
    'conversation.input.model.options',
    'conversation.input.right',
    'plugins.bundle.config',
    'settings.section'
  ])
  const card = registrations.find((entry) => entry.options.name === 'plugins.bundle.config')
  assert.ok(card)
  assert.equal(card.options.key, 'dsh-workbuddy-kit', 'the card must attach to this bundle’s own Plugins page')
  const menu = registrations.find((entry) => entry.options.name === 'conversation.input.model.options')
  assert.ok(menu)
  assert.equal(menu.options.id, 'workbuddy-kit-headroom')
  assert.equal(typeof menu.options.order, 'number')
  // A Settings section of our own: in vendor mode the upstream browser half is not
  // shipped, so without this entry the Settings page has no WorkBuddy surface.
  // The composer pill: the only place a user sees a balance without opening a panel.
  const pill = registrations.find((entry) => entry.options.name === 'conversation.input.right')
  assert.ok(pill, 'the credits pill must be registered')
  assert.equal(pill.options.id, 'workbuddy-kit-credits')
  assert.equal(typeof pill.options.order, 'number')
  const settings = registrations.find((entry) => entry.options.name === 'settings.section')
  assert.ok(settings, 'settings.section must be registered')
  assert.equal(settings.options.id, 'workbuddy-kit')
  assert.equal(typeof settings.options.order, 'number')
  assert.equal(settings.options.locale, 'workbuddy-kit')
})

test('both components render without throwing', () => {
  const { registrations } = loadClient()
  for (const { options, component } of registrations) {
    assert.equal(typeof component, 'function', `${options.name} must register a component`)
    if (options.name === 'plugins.bundle.config') {
      for (const view of ['page', 'summary']) {
        const tree = component({ view })
        assert.ok(tree && typeof tree === 'object', `card view=${view} must return an element`)
      }
    } else {
      const tree = component({ locked: false, dismiss: () => {}, reportFailure: () => {} })
      assert.ok(tree && typeof tree === 'object', `${options.name} must return an element`)
    }
  }
})

test('talks to the kit routes and never persists the control key', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('/plugins/workbuddy-kit/status'), 'reads the kit status route')
  assert.ok(source.includes('/plugins/workbuddy-kit/action'), 'posts to the kit action route')
  // The key is per process: persisting it would hand a stale one to the next page
  // load and break every write until a refresh.
  assert.ok(!/localStorage\.(setItem|set)/.test(source), 'the control key must not be persisted')
  assert.ok(!/sessionStorage\.(setItem|set)/.test(source), 'the control key must not be persisted')
  assert.ok(!/style:\s*\[/.test(source), 'React DOM style props must be plain objects, never arrays')
})

test('mounts and disposes the scoped stylesheet when document.head is available', () => {
  const { headChildren, cleanups } = loadClient({ withHead: true })
  assert.equal(headChildren.length, 1)
  assert.equal(headChildren[0].id, 'workbuddy-kit-styles')
  assert.match(headChildren[0].textContent, /@layer workbuddy-kit/)
  for (const dispose of cleanups) dispose()
  assert.equal(headChildren.length, 0)
})
