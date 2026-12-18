// Client registration tests.
//
// client.js is a browser module: importing it registers one module definition
// with the host's module loader. The fake React only has to build elements —
// the panel itself is not rendered here.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

let definition
globalThis.window = {
  __ModuleLoader__: {
    load: registered => { definition = registered },
  },
}
await import(pathToFileURL(join(import.meta.dirname, '..', 'client.js')).href)

const React = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children } }),
}
const plugin = definition.factory(name => {
  assert.equal(name, 'react')
  return React
})

/** Mount the plugin against a fake client context. */
function mountClient({ withBetterSidebar = true } = {}) {
  const state = { tabs: [], betterTabs: [], slots: [], disposers: [], betterDisposed: false, tabDisposed: false }
  const services = {
    sidebarRightTabs: {
      register: tab => {
        state.tabs.push(tab)
        return () => { state.tabDisposed = true }
      },
    },
  }
  if (withBetterSidebar) {
    services.betterSidebar = {
      registerTab: descriptor => {
        state.betterTabs.push(descriptor)
        return () => { state.betterDisposed = true }
      },
    }
  }
  const ctx = {
    effect: fn => {
      const dispose = fn()
      if (typeof dispose === 'function') state.disposers.push(dispose)
      return dispose
    },
    inject: (deps, callback) => {
      if (services[deps[0]] === undefined) return undefined
      return callback({ get: name => services[name] })
    },
    slots: {
      inject: (_key, callback) => callback(),
      register: (spec, component) => {
        state.slots.push({ spec, component })
        return () => {}
      },
    },
  }
  plugin.apply(ctx)
  return state
}

test('client registers a bottom workbench tab when betterSidebar is available', () => {
  const state = mountClient()
  assert.equal(state.betterTabs.length, 1)
  const descriptor = state.betterTabs[0]
  assert.equal(descriptor.id, 'dsh-capability-map')
  assert.equal(descriptor.bottomOnly, true)
  assert.equal(descriptor.single, true)
  assert.equal(descriptor.title(), '能力地图')
  assert.equal(typeof descriptor.component, 'function')
  assert.equal(descriptor.available({}, { sessionId: 'session-1' }), true)
  assert.equal(descriptor.available({}, {}), false)
  assert.equal(state.tabs.length, 1)
  assert.equal(state.tabs[0].id, 'dsh-capability-map')
})

test('client keeps the native right-sidebar tab when betterSidebar is unavailable', () => {
  const state = mountClient({ withBetterSidebar: false })
  assert.equal(state.betterTabs.length, 0)
  assert.equal(state.tabs.length, 1)
  assert.equal(state.tabs[0].kind, 'dsh-capability-map')
})

test('bottom workbench tab disposes its descriptor with the plugin', () => {
  const state = mountClient()
  assert.equal(state.betterDisposed, false)
  for (const dispose of state.disposers) dispose()
  assert.equal(state.betterDisposed, true)
  assert.equal(state.tabDisposed, true)
})

test('bottom workbench tab passes the session and visibility to the panel', () => {
  const state = mountClient()
  const element = state.betterTabs[0].component({
    scope: { sessionId: 'session-1' },
    visible: false,
  })
  assert.equal(typeof element.type, 'function')
  assert.equal(element.props.sessionId, 'session-1')
  assert.equal(element.props.visible, false)
})
