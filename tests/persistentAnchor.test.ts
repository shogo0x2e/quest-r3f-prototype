import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COLOCATION_ANCHOR_STORAGE_KEY,
  clearPersistedAnchor,
  getOrStartSessionRestore,
  hasKnownPersistentAnchor,
  isInvalidAnchorError,
  loadSavedAnchor,
  savePersistedAnchor,
} from '../src/xr/persistentAnchor'

test('hasKnownPersistentAnchor supports Set<string>, string[], and absent lists', () => {
  assert.equal(
    hasKnownPersistentAnchor({ persistentAnchors: new Set(['a', 'b']) } as unknown as XRSession, 'a'),
    true,
  )
  assert.equal(
    hasKnownPersistentAnchor({ persistentAnchors: new Set(['a', 'b']) } as unknown as XRSession, 'c'),
    false,
  )
  assert.equal(
    hasKnownPersistentAnchor({ persistentAnchors: ['x', 'y'] } as unknown as XRSession, 'y'),
    true,
  )
  assert.equal(
    hasKnownPersistentAnchor({ persistentAnchors: ['x', 'y'] } as unknown as XRSession, 'z'),
    false,
  )
  assert.equal(hasKnownPersistentAnchor({} as unknown as XRSession, 'a'), null)
})

test('getOrStartSessionRestore deduplicates concurrent StrictMode calls per XRSession', async () => {
  let callCount = 0
  const fakeAnchor = { anchorSpace: {} as XRSpace, delete() {} } as unknown as XRAnchor
  const fakeSession = {
    restorePersistentAnchor(handle: string) {
      callCount += 1
      assert.equal(handle, 'uuid-123')
      return Promise.resolve(fakeAnchor)
    },
  } as unknown as XRSession

  const p1 = getOrStartSessionRestore(fakeSession, 'uuid-123')
  const p2 = getOrStartSessionRestore(fakeSession, 'uuid-123')
  assert.equal(callCount, 1)
  assert.equal(p1, p2)
  assert.equal(await p1, fakeAnchor)
  assert.equal(await p2, fakeAnchor)
})

test('isInvalidAnchorError identifies stale/missing anchor rejections', () => {
  assert.equal(isInvalidAnchorError(new DOMException('Missing', 'NotFoundError')), true)
  assert.equal(isInvalidAnchorError(new DOMException('Invalid', 'InvalidStateError')), true)
  assert.equal(isInvalidAnchorError(new Error('Anchor UUID not found')), true)
  assert.equal(isInvalidAnchorError(new DOMException('Aborted', 'AbortError')), false)
  assert.equal(isInvalidAnchorError(new Error('Temporary network issue')), false)
})

test('localStorage anchor persistence validates and clears records safely', () => {
  const store = new Map<string, string>()
  const prevWindow = (globalThis as { window?: unknown }).window
  ;(globalThis as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
    },
  }

  try {
    assert.equal(loadSavedAnchor(), null)
    savePersistedAnchor({ handle: 'handle-1', baselineMeters: 0.55 })
    assert.deepEqual(loadSavedAnchor(), { handle: 'handle-1', baselineMeters: 0.55 })

    store.set(COLOCATION_ANCHOR_STORAGE_KEY, JSON.stringify({ handle: '', baselineMeters: 0.55 }))
    assert.equal(loadSavedAnchor(), null)

    store.set(COLOCATION_ANCHOR_STORAGE_KEY, JSON.stringify({ handle: 'h', baselineMeters: 0.01 }))
    assert.equal(loadSavedAnchor(), null)

    clearPersistedAnchor()
    assert.equal(store.has(COLOCATION_ANCHOR_STORAGE_KEY), false)
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window
    } else {
      ;(globalThis as { window?: unknown }).window = prevWindow
    }
  }
})
