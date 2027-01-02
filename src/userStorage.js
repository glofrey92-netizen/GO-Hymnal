// Account-owned local data is namespaced by the authenticated Firebase UID.
// Legacy unscoped keys are deliberately left untouched.
export function userStorageKey(uid, baseKey) {
  if (typeof uid !== 'string' || !uid.trim()) return null
  return `${baseKey}::${encodeURIComponent(uid)}`
}

export function readUserStorage(uid, baseKey, fallback = []) {
  const key = userStorageKey(uid, baseKey)
  if (!key) return fallback

  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value)
  } catch {
    return fallback
  }
}

export function writeUserStorage(uid, baseKey, value) {
  const key = userStorageKey(uid, baseKey)
  if (!key) return false

  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeUserStorage(uid, baseKey) {
  const key = userStorageKey(uid, baseKey)
  if (!key) return false

  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}


// One-time recovery of pre-account local data.
// Legacy data belongs exclusively to the verified original owner.
export function migrateLegacyUserStorage(uid, email) {
  if (typeof uid !== 'string' || !uid.trim()) return false
  if (String(email || '').trim().toLowerCase() !== 'glofrey92@gmail.com') {
    return false
  }

  const marker = `go-hymnal-legacy-migration-v1::${encodeURIComponent(uid)}`

  try {
    if (localStorage.getItem(marker) === 'complete') return true

    const keys = [
      'go-hymnal-favourites',
      'go-hymnal-devotional-favourites',
      'go-hymnal-premium-notes',
      'go-hymnal-premium-notes-draft',
      'go-hymnal-service-playlists',
      'go-hymnal-recent'
    ]

    for (const baseKey of keys) {
      const legacyRaw = localStorage.getItem(baseKey)
      if (legacyRaw === null) continue

      let legacyValue
      try {
        legacyValue = JSON.parse(legacyRaw)
      } catch {
        continue
      }

      if (baseKey === 'go-hymnal-premium-notes-draft') {
        if (
          legacyValue === null ||
          typeof legacyValue !== 'object' ||
          Array.isArray(legacyValue)
        ) continue
      } else if (!Array.isArray(legacyValue)) {
        continue
      }

      const targetKey = userStorageKey(uid, baseKey)
      const currentRaw = localStorage.getItem(targetKey)

      if (currentRaw === null) {
        localStorage.setItem(targetKey, JSON.stringify(legacyValue))
        continue
      }

      // The Planner may already have saved an empty array on first login.
      // Recover non-empty legacy data only when the account copy is empty.
      let currentValue
      try {
        currentValue = JSON.parse(currentRaw)
      } catch {
        continue
      }

      const currentIsEmptyArray =
        Array.isArray(currentValue) && currentValue.length === 0
      const legacyIsNonEmptyArray =
        Array.isArray(legacyValue) && legacyValue.length > 0

      if (currentIsEmptyArray && legacyIsNonEmptyArray) {
        localStorage.setItem(targetKey, JSON.stringify(legacyValue))
      }

      // Never replace an existing non-empty account record.
    }

    localStorage.setItem(marker, 'complete')
    return true
  } catch {
    // Leave the marker unset so recovery can be retried.
    return false
  }
}


// Remove only records belonging to the specified authenticated account.
// Global preferences, legacy records and other users' records are preserved.
export function removeAllUserStorage(uid) {
  if (typeof uid !== 'string' || !uid.trim()) return false

  const suffix = `::${encodeURIComponent(uid)}`
  const migrationMarker =
    `go-hymnal-legacy-migration-v1::${encodeURIComponent(uid)}`

  try {
    const keysToRemove = []

    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (
        key &&
        (key.endsWith(suffix) || key === migrationMarker)
      ) {
        keysToRemove.push(key)
      }
    }

    for (const key of keysToRemove) {
      localStorage.removeItem(key)
    }

    return true
  } catch {
    return false
  }
}
