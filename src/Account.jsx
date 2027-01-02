import { useEffect, useRef, useState } from 'react'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import { removeAllUserStorage } from './userStorage.js'

const MEMBERSHIP_ENDPOINT =
  import.meta.env.VITE_MEMBERSHIP_ENDPOINT ||
  'https://go-hymnal-membership.glofrey92.workers.dev/membershipStatus'

const SECURE_FUNCTIONS_BASE =
  'https://us-central1-go-hymnal.cloudfunctions.net'

function readTokenClaims(token) {
  try {
    const payload = token.split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(token.split('.')[1].length / 4) * 4, '=')
    return JSON.parse(atob(payload))
  } catch {
    return {}
  }
}

function formatDate(value) {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Not available'

  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
}

function Account({ onBack, authOnly = false }) {
  const [user, setUser] = useState(null)
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [membership, setMembership] = useState(null)
  const [membershipLoading, setMembershipLoading] = useState(false)
  const [membershipError, setMembershipError] = useState('')
  const membershipRequestRef = useRef(0)

  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [bootstrapSecret, setBootstrapSecret] = useState('')
  const [bootstrapPassword, setBootstrapPassword] = useState('')
  const [adminTargetIdentity, setAdminTargetIdentity] = useState('')
  const [adminSubscriptionStatus, setAdminSubscriptionStatus] = useState('active')
  const [adminExpiry, setAdminExpiry] = useState('')
  const [adminBusy, setAdminBusy] = useState(false)
  const [adminMessage, setAdminMessage] = useState('')
  const [showDeleteAccount, setShowDeleteAccount] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  useEffect(() => {
    let listener
    let mounted = true

    FirebaseAuthentication.getCurrentUser()
      .then(result => {
        if (mounted) setUser(result.user || null)
      })
      .catch(() => {
        if (mounted) setUser(null)
      })

    FirebaseAuthentication.addListener(
      'authStateChange',
      change => {
        if (mounted) {
          setUser(change.user || null)
        }
      }
    ).then(handle => {
      listener = handle
      if (!mounted) listener?.remove()
    }).catch(() => {})

    return () => {
      mounted = false
      listener?.remove()
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const refreshAdminClaim = async () => {
      if (!user?.uid) {
        setIsSuperAdmin(false)
        return
      }

      try {
        const result = await FirebaseAuthentication.getIdToken({
          forceRefresh: true
        })
        const claims = readTokenClaims(result?.token || '')
        if (!cancelled) setIsSuperAdmin(claims.superAdmin === true)
      } catch {
        if (!cancelled) setIsSuperAdmin(false)
      }
    }

    refreshAdminClaim()
    return () => {
      cancelled = true
    }
  }, [user?.uid])

  const clearMessages = () => {
    setError('')
    setMessage('')
  }

  const explainError = err => {
    const code = err?.code || ''

    const messages = {
      'auth/email-already-in-use':
        'This email already has an account. Please sign in.',
      'auth/invalid-email':
        'Please enter a valid email address.',
      'auth/weak-password':
        'Choose a stronger password.',
      'auth/invalid-credential':
        'Incorrect email or password.',
      'auth/user-not-found':
        'No account was found with this email.',
      'auth/wrong-password':
        'Incorrect password.',
      'auth/network-request-failed':
        'Network error. Check your internet connection.',
      'auth/too-many-requests':
        'Too many attempts. Please try again later.',
      'auth/popup-closed-by-user':
        'Google sign-in was cancelled.',
      'auth/account-exists-with-different-credential':
        'This email already uses another sign-in method. Sign in with that method first.'
    }

    return messages[code] ||
      err?.message ||
      'Something went wrong. Please try again.'
  }

  const syncMembership = async () => {
    const requestId = ++membershipRequestRef.current

    setMembershipLoading(true)
    setMembershipError('')

    try {
      const tokenResult =
        await FirebaseAuthentication.getIdToken()

      const token = tokenResult?.token

      if (!token) {
        throw new Error('Unable to obtain your account session.')
      }

      const response = await fetch(MEMBERSHIP_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.error || 'Unable to load membership information.'
        )
      }

      if (requestId !== membershipRequestRef.current) return

      if (!user?.uid || data?.uid !== user.uid) {
        throw new Error(
          'Membership account verification failed. Please sign in again.'
        )
      }

      const validEntitlements = [
        'active_subscription',
        'trial',
        'expired'
      ]

      if (
        !validEntitlements.includes(data.entitlementStatus) ||
        !Number.isFinite(data.trialDaysRemaining) ||
        data.trialDaysRemaining < 0 ||
        typeof data.isTrialActive !== 'boolean' ||
        !data.trialStartAt ||
        !Number.isFinite(Date.parse(data.trialStartAt)) ||
        !data.trialEndAt ||
        !Number.isFinite(Date.parse(data.trialEndAt)) ||
        Date.parse(data.trialEndAt) <= Date.parse(data.trialStartAt) ||
        !['active', 'none'].includes(data.subscriptionStatus) ||
        (data.subscriptionExpiryAt !== null &&
          data.subscriptionExpiryAt !== undefined &&
          !Number.isFinite(Date.parse(data.subscriptionExpiryAt)))
      ) {
        throw new Error(
          'The membership service returned invalid information.'
        )
      }

      setMembership(data)
    } catch (err) {
      if (requestId !== membershipRequestRef.current) return

      setMembership(null)
      setMembershipError(
        err?.message ||
        'Membership information could not be loaded.'
      )
    } finally {
      if (requestId === membershipRequestRef.current) {
        setMembershipLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!user) {
      membershipRequestRef.current += 1
      setMembership(null)
      setMembershipError('')
      setMembershipLoading(false)
      return
    }

    syncMembership()

    return () => {
      membershipRequestRef.current += 1
    }
  }, [user?.uid])

  const handleRegister = async event => {
    event.preventDefault()
    clearMessages()

    if (password.length < 6) {
      setError(
        'Your password must contain at least 6 characters.'
      )
      return
    }

    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    if (!name.trim()) {
      setError('Please enter your full name.')
      return
    }

    setBusy(true)

    try {
      const result =
        await FirebaseAuthentication.createUserWithEmailAndPassword({
          email: email.trim(),
          password
        })

      await FirebaseAuthentication.updateProfile({
        displayName: name.trim()
      })

      await FirebaseAuthentication.sendEmailVerification()

      const current =
        await FirebaseAuthentication.getCurrentUser()

      setUser(current.user || result.user || null)
      setMessage(
        'Your account has been created. Please check your email and verify your address.'
      )
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleLogin = async event => {
    event.preventDefault()
    clearMessages()
    setBusy(true)

    try {
      const result =
        await FirebaseAuthentication.signInWithEmailAndPassword({
          email: email.trim(),
          password
        })

      setUser(result.user || null)
      setPassword('')
      setMessage('You are signed in successfully.')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleGoogle = async () => {
    clearMessages()
    setBusy(true)

    try {
      const result =
        await FirebaseAuthentication.signInWithGoogle()

      setUser(result.user || null)
      setMessage('Google sign-in successful.')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async event => {
    event.preventDefault()
    clearMessages()

    if (!email.trim()) {
      setError('Enter your email address first.')
      return
    }

    setBusy(true)

    try {
      await FirebaseAuthentication.sendPasswordResetEmail({
        email: email.trim()
      })

      setMessage(
        'Password reset instructions have been sent to your email.'
      )
      setMode('login')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleVerification = async () => {
    clearMessages()
    setBusy(true)

    try {
      await FirebaseAuthentication.sendEmailVerification()
      setMessage('A new verification email has been sent.')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const refreshUser = async () => {
    clearMessages()
    setBusy(true)

    try {
      await FirebaseAuthentication.reload()

      const result =
        await FirebaseAuthentication.getCurrentUser()

      setUser(result.user || null)

      setMessage(
        result.user?.emailVerified
          ? 'Your email address is verified.'
          : 'Your email is not yet verified. Please check your inbox.'
      )
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    clearMessages()
    setBusy(true)

    try {
      await FirebaseAuthentication.signOut()
      setUser(null)
      setMembership(null)
      setMode('login')
      setMessage('You have signed out.')
    } catch (err) {
      setError(explainError(err))
    } finally {
      setBusy(false)
    }
  }

  const postSecureFunction = async (functionName, payload) => {
    const tokenResult = await FirebaseAuthentication.getIdToken({
      forceRefresh: true
    })
    const token = tokenResult?.token
    if (!token) throw new Error('Your account session could not be verified.')

    const response = await fetch(
      `${SECURE_FUNCTIONS_BASE}/${functionName}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      }
    )

    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(result.error || 'The secure operation failed.')
    }
    return result
  }

  const completeSuperAdminBootstrap = async reauthenticate => {
    setAdminBusy(true)
    setAdminMessage('')
    setError('')

    try {
      const result = await reauthenticate()
      if (result?.user?.uid !== user?.uid) {
        await FirebaseAuthentication.signOut().catch(() => {})
        setUser(null)
        throw new Error(
          'The reauthenticated account does not match the designated administrator account.'
        )
      }

      await postSecureFunction('bootstrapSuperAdmin', {
        bootstrapSecret
      })

      const refreshed = await FirebaseAuthentication.getIdToken({
        forceRefresh: true
      })
      setIsSuperAdmin(
        readTokenClaims(refreshed?.token || '').superAdmin === true
      )
      setBootstrapSecret('')
      setBootstrapPassword('')
      setAdminMessage(
        'Super Administrator access has been assigned to this verified account. Your administrator tools are now available.'
      )
    } catch (err) {
      setError(explainError(err))
    } finally {
      setAdminBusy(false)
    }
  }

  const handleSuperAdminBootstrap = async event => {
    event.preventDefault()
    if (!user?.email || !bootstrapPassword) {
      setError('Enter your current account password to verify administrator setup.')
      return
    }

    await completeSuperAdminBootstrap(() =>
      FirebaseAuthentication.signInWithEmailAndPassword({
        email: user.email,
        password: bootstrapPassword
      })
    )
  }

  const handleSuperAdminBootstrapGoogle = async () => {
    await completeSuperAdminBootstrap(() =>
      FirebaseAuthentication.signInWithGoogle()
    )
  }

  const handleAdminMembershipUpdate = async event => {
    event.preventDefault()
    setAdminBusy(true)
    setAdminMessage('')
    setError('')

    try {
      const expiry = adminSubscriptionStatus === 'active'
        ? new Date(adminExpiry).toISOString()
        : null

      await postSecureFunction('adminMembership', {
        targetIdentity: adminTargetIdentity.trim(),
        subscriptionStatus: adminSubscriptionStatus,
        subscriptionExpiryAt: expiry
      })

      setAdminMessage(
        adminSubscriptionStatus === 'active'
          ? 'The membership subscription has been activated or updated.'
          : 'The membership subscription has been cancelled.'
      )
      setAdminTargetIdentity('')
      setAdminExpiry('')
    } catch (err) {
      setError(
        err instanceof RangeError
          ? 'Please enter a valid subscription expiry date.'
          : explainError(err)
      )
    } finally {
      setAdminBusy(false)
    }
  }

  const completeAccountDeletion = async reauthenticate => {
    if (deleteConfirmation !== 'DELETE') {
      setError('Type DELETE exactly to confirm account deletion.')
      return
    }

    setDeleteBusy(true)
    setError('')
    setMessage('')

    const uid = user?.uid

    try {
      if (!uid) throw new Error('No signed-in account was found.')

      const result = await reauthenticate()
      const verifiedUid = result?.user?.uid

      if (verifiedUid !== uid) {
        await FirebaseAuthentication.signOut().catch(() => {})
        setUser(null)
        throw new Error(
          'The reauthenticated account does not match the account being deleted. Please sign in again.'
        )
      }

      await postSecureFunction('deleteAccount', {})
      const localCleanupSucceeded = removeAllUserStorage(uid)

      await FirebaseAuthentication.signOut().catch(() => {})
      setUser(null)
      setMembership(null)
      setIsSuperAdmin(false)
      setShowDeleteAccount(false)
      setDeletePassword('')
      setDeleteConfirmation('')

      if (!localCleanupSucceeded) {
        setMessage(
          'Your account was deleted, but some local data could not be cleared. Please clear the app storage on this device.'
        )
      } else {
        setMessage('Your GO Hymnal account and its associated server data have been deleted.')
      }
    } catch (err) {
      setError(explainError(err))
    } finally {
      setDeleteBusy(false)
    }
  }

  const handleDeleteWithPassword = async event => {
    event.preventDefault()
    if (!user?.email || !deletePassword) {
      setError('Enter your current account password to continue.')
      return
    }

    await completeAccountDeletion(() =>
      FirebaseAuthentication.signInWithEmailAndPassword({
        email: user.email,
        password: deletePassword
      })
    )
  }

  const handleDeleteWithGoogle = async () => {
    await completeAccountDeletion(() =>
      FirebaseAuthentication.signInWithGoogle()
    )
  }

  const membershipLabel = membership?.entitlementStatus ===
    'active_subscription'
      ? 'Active subscription'
      : membership?.entitlementStatus === 'trial'
        ? 'Free trial active'
        : 'Trial ended'

  return (
    <section className={`gh-account-page${authOnly ? " gh-account-auth-launch" : ""}`}>
      <div className="gh-feature-page-heading">

        <div>
          <h2>{authOnly ? 'Welcome to GO Hymnal' : 'My Account'}</h2>
        </div>
      </div>

      <div className="gh-account-card">
        {user && !authOnly ? (
          <>
            <div className="gh-account-avatar">
              {(user.displayName || user.email || 'U')
                .charAt(0).toUpperCase()}
            </div>

            <h3>{user.displayName || 'GO Hymnal User'}</h3>
            <p className="gh-account-email">{user.email}</p>

            <div className="gh-account-status">
              <span>Account status</span>
              <strong>Connected</strong>
            </div>

            <div className="gh-account-status">
              <span>Email verification</span>
              <strong className={
                user.emailVerified ? 'verified' : 'unverified'
              }>
                {user.emailVerified ? 'Verified' : 'Not verified'}
              </strong>
            </div>

            {!user.emailVerified && (
              <div className="gh-account-verification">
                <p>
                  Please verify your email address to help secure your account.
                </p>

                <button
                  type="button"
                  onClick={handleVerification}
                  disabled={busy}
                >
                  Resend verification email
                </button>

                <button
                  type="button"
                  className="gh-account-text-button"
                  onClick={refreshUser}
                  disabled={busy}
                >
                  I have verified my email
                </button>
              </div>
            )}

            <div className="gh-account-membership">
              <div className="gh-account-membership-heading">
                <strong>Membership</strong>
                {membership && (
                  <span className={
                    membership.entitlementStatus === 'expired'
                      ? 'gh-membership-expired'
                      : 'gh-membership-active'
                  }>
                    {membershipLabel}
                  </span>
                )}
              </div>

              {membershipLoading && (
                <p>Loading membership information...</p>
              )}

              {!membershipLoading && membership && (
                <>
                  <div className="gh-account-status">
                    <span>Trial period</span>
                    <strong>
                      {membership.isTrialActive
                        ? `${membership.trialDaysRemaining} days remaining`
                        : membership.entitlementStatus ===
                          'active_subscription'
                          ? 'Completed'
                          : 'Ended'}
                    </strong>
                  </div>

                  <div className="gh-account-status">
                    <span>Trial started</span>
                    <strong>
                      {formatDate(membership.trialStartAt)}
                    </strong>
                  </div>

                  <div className="gh-account-status">
                    <span>Trial expires</span>
                    <strong>
                      {formatDate(membership.trialEndAt)}
                    </strong>
                  </div>

                  <div className="gh-account-status">
                    <span>Subscription</span>
                    <strong>
                      {membership.entitlementStatus === 'active_subscription'
                        ? 'Active'
                        : 'No active subscription'}
                    </strong>
                  </div>

                  {membership.subscriptionExpiryAt && (
                    <div className="gh-account-status">
                      <span>Subscription expiry</span>
                      <strong>
                        {formatDate(
                          membership.subscriptionExpiryAt
                        )}
                      </strong>
                    </div>
                  )}
                </>
              )}

              {!membershipLoading && membershipError && (
                <div className="gh-account-membership-error">
                  <p>{membershipError}</p>
                  <button
                    type="button"
                    onClick={syncMembership}
                    disabled={membershipLoading}
                  >
                    Retry
                  </button>
                </div>
              )}

              {!membershipLoading && !membership && !membershipError && (
                <p>Membership information is not yet available.</p>
              )}
            </div>

            {user.email?.trim().toLowerCase() === 'glofrey92@gmail.com' &&
              user.emailVerified && !isSuperAdmin && (
                <div className="gh-account-admin-panel">
                  <h3>Super Administrator setup</h3>
                  <p>
                    This verified account is eligible for the one-time administrator setup.
                    Enter the setup secret configured by the project owner.
                  </p>
                  <form onSubmit={handleSuperAdminBootstrap}>
                    <label>
                      Current account password
                      <input
                        type="password"
                        value={bootstrapPassword}
                        onChange={event => setBootstrapPassword(event.target.value)}
                        autoComplete="current-password"
                        required
                      />
                    </label>
                    <label>
                      One-time setup secret
                      <input
                        type="password"
                        value={bootstrapSecret}
                        onChange={event => setBootstrapSecret(event.target.value)}
                        autoComplete="off"
                        required
                      />
                    </label>
                    <button type="submit" disabled={adminBusy}>
                      {adminBusy ? 'Verifying...' : 'Activate Super Administrator'}
                    </button>
                  </form>
                  <button
                    type="button"
                    className="gh-account-text-button"
                    onClick={handleSuperAdminBootstrapGoogle}
                    disabled={adminBusy}
                  >
                    Use Google reauthentication instead
                  </button>
                </div>
              )}

            {isSuperAdmin && (
              <div className="gh-account-admin-panel">
                <h3>Super Administrator</h3>
                <p>
                  Manage subscription access. Changes are verified by the secure
                  backend and recorded in the membership audit log.
                </p>
                <form onSubmit={handleAdminMembershipUpdate}>
                  <label>
                    Member email address or Firebase UID
                    <input
                      type="text"
                      value={adminTargetIdentity}
                      onChange={event => setAdminTargetIdentity(event.target.value)}
                      placeholder="Enter email address or UID"
                      autoComplete="off"
                      required
                    />
                  </label>

                  <label>
                    Subscription action
                    <select
                      value={adminSubscriptionStatus}
                      onChange={event => setAdminSubscriptionStatus(event.target.value)}
                    >
                      <option value="active">Activate / update subscription</option>
                      <option value="none">Cancel subscription</option>
                    </select>
                  </label>

                  {adminSubscriptionStatus === 'active' && (
                    <label>
                      Subscription expiry
                      <input
                        type="datetime-local"
                        value={adminExpiry}
                        onChange={event => setAdminExpiry(event.target.value)}
                        required
                      />
                    </label>
                  )}

                  <button type="submit" disabled={adminBusy}>
                    {adminBusy ? 'Updating...' : 'Save Membership'}
                  </button>
                </form>
                {adminMessage && (
                  <p className="gh-account-message" role="status">{adminMessage}</p>
                )}
              </div>
            )}

            <div className="gh-account-danger-zone">
              {!showDeleteAccount ? (
                <button
                  type="button"
                  className="gh-account-danger-button"
                  onClick={() => {
                    setShowDeleteAccount(true)
                    setError('')
                    setMessage('')
                  }}
                  disabled={busy || deleteBusy}
                >
                  Delete Account
                </button>
              ) : (
                <>
                  <h3>Delete your account</h3>
                  <p>
                    This permanently deletes your Firebase account, its Cloudflare
                    membership record, and server-side account data. Personal data
                    stored only on another device cannot be remotely erased.
                  </p>
                  <form onSubmit={handleDeleteWithPassword}>
                    <label>
                      Current account password
                      <input
                        type="password"
                        value={deletePassword}
                        onChange={event => setDeletePassword(event.target.value)}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                      />
                    </label>
                    <label>
                      Type DELETE to confirm
                      <input
                        type="text"
                        value={deleteConfirmation}
                        onChange={event => setDeleteConfirmation(event.target.value)}
                        autoComplete="off"
                        required
                      />
                    </label>
                    <button
                      type="submit"
                      className="gh-account-danger-button"
                      disabled={deleteBusy}
                    >
                      {deleteBusy ? 'Deleting account...' : 'Reauthenticate and Delete'}
                    </button>
                  </form>
                  <button
                    type="button"
                    className="gh-account-text-button"
                    onClick={handleDeleteWithGoogle}
                    disabled={deleteBusy}
                  >
                    Reauthenticate with Google and Delete
                  </button>
                  <button
                    type="button"
                    className="gh-account-text-button"
                    onClick={() => {
                      setShowDeleteAccount(false)
                      setDeletePassword('')
                      setDeleteConfirmation('')
                    }}
                    disabled={deleteBusy}
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="gh-account-primary"
              onClick={handleSignOut}
              disabled={busy}
            >
              {busy ? 'Please wait...' : 'Sign Out'}
            </button>
          </>
        ) : (
          <>
            <div className="gh-account-symbol">♬</div>

            <h3>
              {mode === 'register'
                ? 'Create your account'
                : mode === 'login'
                  ? 'Welcome back'
                  : 'Reset your password'}
            </h3>

            <p className="gh-account-description">
              {mode === 'register'
                ? 'Create an account to access your GO Hymnal membership.'
                : mode === 'login'
                  ? 'Sign in to continue with your GO Hymnal account.'
                  : 'Enter your email address to receive password reset instructions.'}
            </p>

            <form onSubmit={
              mode === 'register'
                ? handleRegister
                : mode === 'login'
                  ? handleLogin
                  : handleReset
            }>
              {mode === 'register' && (
                <label>
                  Full name
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    required
                  />
                </label>
              )}

              <label>
                Email address
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </label>

              {mode !== 'reset' && (
                <label>
                  Password
                  <div className="gh-password-field">
                    <input
                    type={showPasswords ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={
                      mode === 'register'
                        ? 'new-password'
                        : 'current-password'
                    }
                    required
                  />
                    <button
                      type="button"
                      className="gh-password-toggle"
                      onClick={() => setShowPasswords(value => !value)}
                      aria-label={showPasswords ? 'Hide password' : 'Show password'}
                    >
                      {showPasswords ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>
              )}

              {mode === 'register' && (
                <label>
                  Confirm password
                  <div className="gh-password-field">
                    <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={e =>
                      setConfirmPassword(e.target.value)
                    }
                    placeholder="Enter your password again"
                    autoComplete="new-password"
                    required
                  />
                    <button
                      type="button"
                      className="gh-password-toggle"
                      onClick={() => setShowPasswords(value => !value)}
                      aria-label={showPasswords ? 'Hide password' : 'Show password'}
                    >
                      {showPasswords ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>
              )}

              <button
                type="submit"
                className="gh-account-primary"
                disabled={busy}
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Send Reset Email'}
              </button>
            </form>

              <div className="gh-account-links">
                  {mode === 'login' && (
                    <button
                      className="gh-account-text-button"
                      type="button"
                      onClick={() => {
                        clearMessages()
                        setMode('reset')
                      }}
                    >
                      Forgot password?
                    </button>
                  )}

                  {mode === 'reset' && (
                    <div className="gh-account-switch">
                      Remember your account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          clearMessages()
                          setMode('login')
                        }}
                      >
                        Sign in
                      </button>
                    </div>
                  )}

                  {mode === 'login' && (
                    <button
                      className="gh-account-text-button"
                      type="button"
                      onClick={() => {
                        clearMessages()
                        setMode('register')
                      }}
                    >
                      Create a new account
                    </button>
                  )}
                </div>

                {mode !== 'reset' && (
                  <>
                    <div className="gh-account-divider">
                      <span>OR</span>
                    </div>

                    <button
                      type="button"
                      className="gh-account-google"
                      onClick={handleGoogle}
                      disabled={busy}
                    >
                      <span className="gh-google-g">G</span>
                      Continue with Google
                    </button>
                  </>
                )}

</>
        )}

        {error && (
          <div className="gh-account-error" role="alert">
            {error}
          </div>
        )}

        {message && (
          <div className="gh-account-message" role="status">
            {message}
          </div>
        )}
      </div>
    </section>
  )
}

export default Account
