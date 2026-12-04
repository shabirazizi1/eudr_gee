// Outbox retry rules: `npm test` (node:test, no extra dependencies).
import { test } from 'node:test'
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })

const { queueFarm, flushOutbox, outboxCount, failedOutbox, discardFailed } = await import('./api.js')

const respond = (status) => async () => {
  if (status === 'network') throw new TypeError('Failed to fetch')
  return { ok: status < 400, status, statusText: 'x', json: async () => ({ detail: `server said ${status}` }) }
}

test('4xx parks the draft as failed, network errors and 5xx keep retrying', async () => {
  store.clear()
  queueFarm({ name: 'Forbidden farm' })
  globalThis.fetch = respond(403)
  assert.equal(await flushOutbox(), 0)
  assert.equal(outboxCount(), 0)
  const [failed] = failedOutbox()
  assert.equal(failed.name, 'Forbidden farm')
  assert.equal(failed.error, 'not permitted for your role')

  queueFarm({ name: 'Bad geometry' })
  globalThis.fetch = respond(422)
  await flushOutbox()
  assert.equal(failedOutbox()[1].error, 'server said 422')

  for (const status of ['network', 500]) {
    queueFarm({ name: 'Retry me' })
    globalThis.fetch = respond(status)
    await flushOutbox()
    assert.equal(outboxCount(), 1, `${status} should stay queued`)
    globalThis.fetch = respond(201)
    assert.equal(await flushOutbox(), 1)
    assert.equal(outboxCount(), 0)
  }
  assert.equal(failedOutbox().length, 2)

  discardFailed(failed.id)
  assert.deepEqual(failedOutbox().map((f) => f.name), ['Bad geometry'])
})

test('two drafts queued in the same millisecond get distinct ids; discarding one keeps the other', async () => {
  store.clear()
  queueFarm({ name: 'A' })
  queueFarm({ name: 'B' })
  const same = '2026-01-01T00:00:00.000Z' // force the collision regardless of machine speed
  store.set('eudr_outbox', JSON.stringify(JSON.parse(store.get('eudr_outbox')).map((d) => ({ ...d, queuedAt: same }))))
  globalThis.fetch = respond(422)
  await flushOutbox()
  const [a, b] = failedOutbox()
  assert.notEqual(a.id, b.id)
  discardFailed(a.id)
  assert.deepEqual(failedOutbox().map((f) => f.name), ['B'])
})

test('a farm queued mid-sync survives, and a second sync does not run concurrently', async () => {
  store.clear()
  queueFarm({ name: 'First' })
  let release
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    await new Promise((r) => { release = r })
    return { ok: true, status: 201, json: async () => ({}) }
  }
  const running = flushOutbox()
  await new Promise((r) => setImmediate(r))
  queueFarm({ name: 'Mid-sync' })
  assert.equal(await flushOutbox(), 0, 'second sync should be a no-op')
  release()
  assert.equal(await running, 1)
  assert.equal(calls, 1)
  assert.equal(outboxCount(), 1)

  globalThis.fetch = respond(201)
  assert.equal(await flushOutbox(), 1)
  assert.equal(outboxCount(), 0)
})

test('old drafts stored without an id still load, sync and can be discarded', async () => {
  store.clear()
  store.set('eudr_outbox', JSON.stringify([{ name: 'Old queued', queuedAt: '2025-01-01T00:00:00.000Z' }]))
  store.set('eudr_outbox_failed', JSON.stringify([{ name: 'Old failed', queuedAt: '2025-01-01T00:00:00.000Z', status: 422 }]))
  const [old] = failedOutbox()
  assert.ok(old.id)
  assert.equal(failedOutbox()[0].id, old.id, 'assigned id is stable across reads')
  discardFailed(old.id)
  assert.equal(failedOutbox().length, 0)

  let sent
  globalThis.fetch = async (_url, opts) => { sent = JSON.parse(opts.body); return respond(201)() }
  assert.equal(await flushOutbox(), 1)
  assert.deepEqual(sent, { name: 'Old queued' }, 'id/queuedAt are not sent to the API')
  assert.equal(outboxCount(), 0)
})
