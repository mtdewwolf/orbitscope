import assert from 'node:assert/strict'
import test from 'node:test'
import { releaseIdleIndex } from '../src/solar/idleIndex.ts'

test('an idle asteroid index survives a quick reopen and is released after a full idle period', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const worker = { terminate: t.mock.fn() }
  const ref = { current: worker }
  const reopen = releaseIdleIndex(ref)
  t.mock.timers.tick(29000)
  reopen()
  t.mock.timers.tick(31000)
  assert.equal(worker.terminate.mock.callCount(), 0)
  assert.equal(ref.current, worker)

  releaseIdleIndex(ref)
  t.mock.timers.tick(30000)
  assert.equal(worker.terminate.mock.callCount(), 1)
  assert.equal(ref.current, null)
  assert.equal(releaseIdleIndex(ref), undefined)
})

test('an old timer cannot clear a replacement worker', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ref = { current: { terminate: t.mock.fn() } }
  releaseIdleIndex(ref)
  const next = { terminate: t.mock.fn() }
  ref.current = next
  t.mock.timers.tick(30000)
  assert.equal(ref.current, next)
  assert.equal(next.terminate.mock.callCount(), 0)
})
