import { useState, useEffect, useRef } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import './App.css'
import collections from './data/collections.js'
import HymnDetails from './HymnDetails.jsx'
import WorshipPlanner from './WorshipPlanner.jsx'
import PremiumNotes from './PremiumNotes.jsx'
import PremiumHymns from './PremiumHymns.jsx'
import DailyDevotional from './DailyDevotional.jsx'
import Account from './Account.jsx'
import { readUserStorage, writeUserStorage, migrateLegacyUserStorage } from './userStorage.js'

function App() {
  const [activeTab, setActiveTab] = useState('Home')
  const [authUser, setAuthUser] = useState(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [personalDataUserId, setPersonalDataUserId] = useState(null)

  useEffect(() => {
    let mounted = true
    let listener
    let authEventReceived = false

    FirebaseAuthentication.addListener(
      'authStateChange',
      change => {
        authEventReceived = true
        if (mounted) {
          setAuthUser(change?.user || null)
          setAuthChecking(false)
        }
      }
    ).then(handle => {
      listener = handle
      if (!mounted) listener?.remove()
    }).catch(() => {})

    FirebaseAuthentication.getCurrentUser()
      .then(result => {
        if (mounted && !authEventReceived) {
          setAuthUser(result?.user || null)
        }
        if (mounted) setAuthChecking(false)
      })
      .catch(() => {
        if (mounted) {
          if (!authEventReceived) setAuthUser(null)
          setAuthChecking(false)
        }
      })

    return () => {
      mounted = false
      listener?.remove()
    }
  }, [])
  const [menuOpen, setMenuOpen] = useState(false)
  const menuPanelRef = useRef(null)
  const menuButtonRef = useRef(null)

  // Close the navigation menu when the user taps outside it.
  useEffect(() => {
    if (!menuOpen) return

    const handleOutsideTap = (event) => {
      if (
        !menuPanelRef.current?.contains(event.target) &&
        !menuButtonRef.current?.contains(event.target)
      ) {
        setMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleOutsideTap)

    return () => {
      document.removeEventListener('pointerdown', handleOutsideTap)
    }
  }, [menuOpen])
  const [premiumSection, setPremiumSection] = useState('Home')
  const [noteDraft, setNoteDraft] = useState('')
  const [noteTitleDraft, setNoteTitleDraft] = useState('')
  const [noteReferenceDraft, setNoteReferenceDraft] = useState('')
  const [noteCategoryDraft, setNoteCategoryDraft] = useState('Personal Reflection')
  const [noteEditorOpen, setNoteEditorOpen] = useState(false)
  const [editingNoteId, setEditingNoteId] = useState(null)
  const [noteSearch, setNoteSearch] = useState('')
  const [noteFilter, setNoteFilter] = useState('All Notes')
  const [playlistDraft, setPlaylistDraft] = useState('')
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(null)
  const [playlistHymnSearch, setPlaylistHymnSearch] = useState('')
  const [playlistDesignationDraft, setPlaylistDesignationDraft] = useState('')
  const [activityDraft, setActivityDraft] = useState('')
  const [activityType, setActivityType] = useState('Opening Prayer')
  const [presentationIndex, setPresentationIndex] = useState(0)
  const [presentationMode, setPresentationMode] = useState(false)

  const [premiumNotes, setPremiumNotes] = useState([])

  const [servicePlaylists, setServicePlaylists] = useState([])
  const [themePreference, setThemePreference] = useState(() =>
    localStorage.getItem('go-hymnal-theme') || 'system'
  )
  const [showThemeOptions, setShowThemeOptions] = useState(false)
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
  )
  const [search, setSearch] = useState('')
  const [selectedHymn, setSelectedHymn] = useState(null)

  const [recentHymns, setRecentHymns] = useState([])

  const [favourites, setFavourites] = useState([])

  const [devotionalFavourites, setDevotionalFavourites] = useState([])

  // Load personal data only from the namespace owned by the current Firebase UID.
  // The render gate below prevents the previous account's state being displayed
  // while a different account's data is being loaded.
  useEffect(() => {
    const uid = authUser?.uid || null
    setPersonalDataUserId(null)

    if (!uid) {
      setPremiumNotes([])
      setServicePlaylists([])
      setRecentHymns([])
      setFavourites([])
      setDevotionalFavourites([])
      return
    }

    // Recover old device data only for its verified original owner.
    migrateLegacyUserStorage(uid, authUser?.email)

    setPremiumNotes(readUserStorage(uid, 'go-hymnal-premium-notes', []))
    setServicePlaylists(readUserStorage(uid, 'go-hymnal-service-playlists', []))
    setRecentHymns(readUserStorage(uid, 'go-hymnal-recent', []))
    setFavourites(readUserStorage(uid, 'go-hymnal-favourites', []))
    setDevotionalFavourites(readUserStorage(uid, 'go-hymnal-devotional-favourites', []))

    setPersonalDataUserId(uid)
  }, [authUser?.uid])

  const [devotionalInitialDate, setDevotionalInitialDate] = useState('')

  // Theme preference and Android system appearance
  useEffect(() => {
    localStorage.setItem('go-hymnal-theme', themePreference)
  }, [themePreference])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = (event) => setSystemDark(event.matches)

    setSystemDark(media.matches)
    media.addEventListener('change', updateSystemTheme)

    return () => media.removeEventListener('change', updateSystemTheme)
  }, [])

  const resolvedTheme =
    themePreference === 'system'
      ? (systemDark ? 'dark' : 'light')
      : themePreference

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme)
  }, [resolvedTheme])

  // Navigation history
  const historyRef = useRef([])
  const plannerBackRef = useRef(null)
  const notesBackRef = useRef(null)
  const premiumHymnsBackRef = useRef(null)
  const devotionalBackRef = useRef(null)
  const restoringRef = useRef(false)
  const currentPageRef = useRef({ activeTab, selectedHymn, search, premiumSection, selectedPlaylistId })

  useEffect(() => {
    const previous = currentPageRef.current

    if (restoringRef.current) {
      restoringRef.current = false
    } else if (
      previous.activeTab !== activeTab ||
      previous.selectedHymn !== selectedHymn ||
      previous.premiumSection !== premiumSection ||
      previous.selectedPlaylistId !== selectedPlaylistId
    ) {
      historyRef.current.push(previous)
    }

    currentPageRef.current = { activeTab, selectedHymn, search, premiumSection, selectedPlaylistId }
  }, [activeTab, selectedHymn, search, premiumSection, selectedPlaylistId])

  const goBack = () => {
    if (activeTab === 'Devotional' && devotionalBackRef.current?.()) return

    if (
      activeTab === 'Premium' &&
      premiumSection === 'Hymns' &&
      premiumHymnsBackRef.current?.()
    ) return

    if (
      activeTab === 'Notes' &&
      notesBackRef.current?.()
    ) return


    if (
      activeTab === 'Planner' &&
      plannerBackRef.current?.()
    ) return

    if (activeTab === 'Account') {
      setActiveTab('Home')
      setSearch('')
      return
    }

    const previous = historyRef.current.pop()

    if (previous) {
      restoringRef.current = true
      setActiveTab(previous.activeTab)
      setSelectedHymn(previous.selectedHymn)
      setSearch(previous.search)
      setPremiumSection(previous.premiumSection || 'Home')
      setSelectedPlaylistId(previous.selectedPlaylistId ?? null)
      return
    }

    if (activeTab !== 'Home' || selectedHymn) {
      setActiveTab('Home')
      setSelectedHymn(null)
      setSearch('')
      return
    }

    if (window.confirm('Do you want to exit GO Hymnal?')) {
      CapacitorApp.exitApp()
    }
  }

  const goBackRef = useRef(goBack)
  goBackRef.current = goBack

  useEffect(() => {
    let backListener

    CapacitorApp.addListener('backButton', () => {
      goBackRef.current()
    }).then(listener => {
      backListener = listener
    })

    return () => {
      backListener?.remove()
    }
  }, [])

  // Favourites
  const saveFavourites = (updated) => {
    if (!authUser?.uid || personalDataUserId !== authUser.uid) return
    setFavourites(updated)
    writeUserStorage(authUser.uid, 'go-hymnal-favourites', updated)
  }

  const isFavourite = (hymn) =>
    favourites.some(item =>
      item.collection === hymn.collection &&
      String(item.number) === String(hymn.number)
    )

  const toggleFavourite = (hymn) => {
    const updated = isFavourite(hymn)
      ? favourites.filter(item =>
          !(item.collection === hymn.collection &&
            String(item.number) === String(hymn.number))
        )
      : [...favourites, hymn]

    saveFavourites(updated)
  }

  const isDevotionalFavourite = (dateKey) =>
    devotionalFavourites.some(item => item.date === dateKey)

  const toggleDevotionalFavourite = (dateKey, title) => {
    const updated = isDevotionalFavourite(dateKey)
      ? devotionalFavourites.filter(item => item.date !== dateKey)
      : [...devotionalFavourites, { date: dateKey, title }]
    if (!authUser?.uid || personalDataUserId !== authUser.uid) return
    setDevotionalFavourites(updated)
    writeUserStorage(authUser.uid, 'go-hymnal-devotional-favourites', updated)
  }

  const openSavedDevotional = (dateKey) => {
    setDevotionalInitialDate(dateKey)
    setSearch('')
    changeTab('Devotional')
  }

  // Collections
  const libraries = collections.map(collection => ({
    name: collection.collection,
    short: collection.abbreviation,
    description: collection.collection,
    count: collection.hymns?.length || 0,
    icon: collection.abbreviation === 'RCH'
      ? '📖'
      : collection.abbreviation === 'SS&S'
        ? '🎼'
        : collection.abbreviation === 'Igbo'
          ? '📜'
          : '🎵'
  }))

  const activeCollection = collections.find(
    collection => collection.abbreviation === activeTab
  )

  // Prepare hymns from every collection
  const allHymns = collections.flatMap(collection =>
    (collection.hymns || []).map(hymn => ({
      ...hymn,
      collection: collection.abbreviation,
      collectionName: collection.collection
    }))
  )

  // Search all hymn text, including verses and choruses
  const matchesSearch = (hymn) => {
    const searchableText = [
      hymn.number,
      hymn.title,
      ...(hymn.verses || []),
      ...(hymn.choruses || []),
      hymn.chorus || '',
      hymn.refrain || ''
    ].join(' ').toLowerCase()

    return searchableText.includes(search.trim().toLowerCase())
  }

  // General tabs search globally; collection pages search locally
  const searchResults = search.trim()
    ? (activeCollection
        ? activeCollection.hymns.map(hymn => ({
            ...hymn,
            collection: activeCollection.abbreviation,
            collectionName: activeCollection.collection
          }))
        : allHymns
      ).filter(matchesSearch)
    : []

  const filteredHymns = activeCollection
    ? activeCollection.hymns.filter(matchesSearch)
    : []

  const openHymn = (hymn) => {
    const item = {
      ...hymn,
      collection: hymn.collection || activeCollection?.abbreviation,
      collectionName: hymn.collectionName || activeCollection?.collection
    }

    const updated = [
      item,
      ...recentHymns.filter(existing =>
        !(existing.collection === item.collection &&
          String(existing.number) === String(item.number))
      )
    ].slice(0, 8)

    if (!authUser?.uid || personalDataUserId !== authUser.uid) return
    setRecentHymns(updated)
    writeUserStorage(authUser.uid, 'go-hymnal-recent', updated)

    setSearch('')
    setActiveTab(item.collection)
    setSelectedHymn(item)
  }

  const openCollection = (abbreviation) => {
    setActiveTab(abbreviation)
    setSelectedHymn(null)
    setSearch('')
  }

  const changeTab = (tab) => {
    setActiveTab(tab)
    setSelectedHymn(null)
  }

  const isSearching = search.trim().length > 0

  const openPremium = (section = 'Home') => {
    setPremiumSection(section)
    setSearch('')
    setSelectedHymn(null)
    changeTab('Premium')
  }

  const savePremiumNotes = (updated) => {
    if (!authUser?.uid || personalDataUserId !== authUser.uid) return
    setPremiumNotes(updated)
    writeUserStorage(authUser.uid, 'go-hymnal-premium-notes', updated)
  }

  const openPremiumNoteEditor = (note = null) => {
    setEditingNoteId(note?.id ?? null)
    setNoteTitleDraft(note?.title || '')
    setNoteDraft(note?.text || '')
    setNoteReferenceDraft(note?.reference || '')
    setNoteCategoryDraft(note?.category || 'Personal Reflection')
    setNoteEditorOpen(true)
  }

  const closePremiumNoteEditor = () => {
    setNoteEditorOpen(false)
    setEditingNoteId(null)
  }

  const savePremiumNote = (event) => {
    event.preventDefault()

    const title = noteTitleDraft.trim()
    const text = noteDraft.trim()

    if (!title || !text) return

    const now = new Date().toLocaleString()

    if (editingNoteId !== null) {
      savePremiumNotes(premiumNotes.map(note =>
        note.id === editingNoteId
          ? {
              ...note,
              title,
              text,
              reference: noteReferenceDraft.trim(),
              category: noteCategoryDraft,
              updatedAt: now
            }
          : note
      ))
    } else {
      savePremiumNotes([
        {
          id: Date.now(),
          title,
          text,
          reference: noteReferenceDraft.trim(),
          category: noteCategoryDraft,
          createdAt: now,
          updatedAt: now
        },
        ...premiumNotes
      ])
    }

    setNoteTitleDraft('')
    setNoteDraft('')
    setNoteReferenceDraft('')
    setNoteCategoryDraft('Personal Reflection')
    closePremiumNoteEditor()
  }

  const deletePremiumNote = (id) => {
    if (!window.confirm('Delete this note permanently?')) return
    savePremiumNotes(premiumNotes.filter(note => note.id !== id))
  }

  const saveServicePlaylists = (updated) => {
    if (!authUser?.uid || personalDataUserId !== authUser.uid) return
    setServicePlaylists(updated)
    writeUserStorage(authUser.uid, 'go-hymnal-service-playlists', updated)
  }

  const getPlaylistItems = (playlist) => {
    if (Array.isArray(playlist.items)) return playlist.items
    return (playlist.hymns || []).map(entry => ({ ...entry, type: 'hymn' }))
  }

  const savePlaylistItems = (playlist, items) => ({
    ...playlist,
    items,
    hymns: items.filter(item => item.type === 'hymn')
  })

  const updatePlaylistDetails = (changes) => {
    saveServicePlaylists(servicePlaylists.map(item =>
      item.id === selectedPlaylistId ? { ...item, ...changes } : item
    ))
  }

  const addServicePlaylist = (event) => {
    event.preventDefault()
    const title = playlistDraft.trim()
    if (!title) return

    const newPlaylist = {
      id: Date.now(),
      title,
      createdAt: new Date().toLocaleString(),
      serviceDate: new Date().toISOString().slice(0, 10),
      serviceTime: '09:00',
      venue: '',
      serviceType: 'Sunday Worship',
      church: '',
      minister: '',
      notes: '',
      hymns: [],
      items: []
    }

    saveServicePlaylists([newPlaylist, ...servicePlaylists])
    setPlaylistDraft('')
  }

  const deleteServicePlaylist = (id) => {
    saveServicePlaylists(servicePlaylists.filter(item => item.id !== id))
    if (selectedPlaylistId === id) {
      setSelectedPlaylistId(null)
      setPresentationMode(false)
    }
  }

  const duplicateServicePlaylist = (id) => {
    const original = servicePlaylists.find(item => item.id === id)
    if (!original) return

    const copiedItems = getPlaylistItems(original).map(entry => ({
      ...entry,
      id: Date.now() + Math.random()
    }))

    const copy = {
      ...original,
      id: Date.now() + Math.random(),
      title: `${original.title} (Copy)`,
      createdAt: new Date().toLocaleString(),
      items: copiedItems,
      hymns: copiedItems.filter(item => item.type === 'hymn')
    }

    saveServicePlaylists([copy, ...servicePlaylists])
  }

  const addHymnToPlaylist = (hymn) => {
    if (selectedPlaylistId === null) return

    const entry = {
      id: Date.now() + Math.random(),
      type: 'hymn',
      collection: hymn.collection,
      collectionName: hymn.collectionName,
      number: hymn.number,
      title: hymn.title,
      designation: playlistDesignationDraft.trim() || 'Unassigned'
    }

    saveServicePlaylists(servicePlaylists.map(playlist =>
      playlist.id === selectedPlaylistId
        ? savePlaylistItems(playlist, [...getPlaylistItems(playlist), entry])
        : playlist
    ))

    setPlaylistHymnSearch('')
    setPlaylistDesignationDraft('')
  }

  const addPlannerActivity = (event) => {
    event.preventDefault()
    if (selectedPlaylistId === null) return

    const title = activityDraft.trim() || activityType
    const entry = {
      id: Date.now() + Math.random(),
      type: 'activity',
      activityType,
      title
    }

    saveServicePlaylists(servicePlaylists.map(playlist =>
      playlist.id === selectedPlaylistId
        ? savePlaylistItems(playlist, [...getPlaylistItems(playlist), entry])
        : playlist
    ))

    setActivityDraft('')
  }

  const updatePlaylistEntry = (entryId, changes) => {
    saveServicePlaylists(servicePlaylists.map(playlist =>
      playlist.id === selectedPlaylistId
        ? savePlaylistItems(
            playlist,
            getPlaylistItems(playlist).map(entry =>
              entry.id === entryId ? { ...entry, ...changes } : entry
            )
          )
        : playlist
    ))
  }

  const removePlaylistEntry = (entryId) => {
    saveServicePlaylists(servicePlaylists.map(playlist =>
      playlist.id === selectedPlaylistId
        ? savePlaylistItems(
            playlist,
            getPlaylistItems(playlist).filter(entry => entry.id !== entryId)
          )
        : playlist
    ))
  }

  const movePlaylistEntry = (entryId, direction) => {
    const playlist = servicePlaylists.find(item => item.id === selectedPlaylistId)
    if (!playlist) return

    const items = [...getPlaylistItems(playlist)]
    const index = items.findIndex(entry => entry.id === entryId)
    const target = index + direction

    if (index < 0 || target < 0 || target >= items.length) return

    ;[items[index], items[target]] = [items[target], items[index]]

    saveServicePlaylists(servicePlaylists.map(item =>
      item.id === selectedPlaylistId ? savePlaylistItems(item, items) : item
    ))
  }

  const buildProgrammeText = (playlist) => {
    const items = getPlaylistItems(playlist)
    const lines = [
      playlist.church || 'GO HYMNAL',
      playlist.title,
      `Service: ${playlist.serviceType || 'Worship Service'}`,
      `Date: ${playlist.serviceDate || 'Not specified'}`,
      `Time: ${playlist.serviceTime || 'Not specified'}`,
      `Venue: ${playlist.venue || 'Not specified'}`,
      `Minister: ${playlist.minister || 'Not specified'}`,
      '',
      'ORDER OF WORSHIP'
    ]

    items.forEach((entry, index) => {
      if (entry.type === 'hymn') {
        lines.push(`${index + 1}. ${entry.collection} ${entry.number} — ${entry.designation || entry.title || 'Hymn'}`)
      } else {
        lines.push(`${index + 1}. ${entry.title || entry.activityType}`)
      }
    })

    if (playlist.notes) {
      lines.push('', 'PLANNING NOTES', playlist.notes)
    }

    return lines.join('\n')
  }

  const shareServiceProgramme = async (playlist) => {
    const text = buildProgrammeText(playlist)

    try {
      if (navigator.share) {
        await navigator.share({
          title: playlist.title,
          text
        })
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        window.alert('Programme copied. You can now paste and share it.')
      } else {
        window.alert(text)
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        window.alert('Sharing is unavailable on this device. You can use Print Programme instead.')
      }
    }
  }


  if (authChecking) {
    return (
      <section className="gh-account-page gh-account-auth-launch">
        <div className="gh-account-card">
          <div className="gh-account-symbol">♬</div>
          <h3>GO Hymnal</h3>
          <p className="gh-account-description">Checking your account...</p>
        </div>
      </section>
    )
  }

  if (!authUser) {
    return <Account authOnly />
  }

  if (personalDataUserId !== authUser.uid) {
    return (
      <section className="gh-account-page gh-account-auth-launch">
        <div className="gh-account-card">
          <div className="gh-account-symbol">♬</div>
          <h3>GO Hymnal</h3>
          <p className="gh-account-description">Loading your personal data...</p>
        </div>
      </section>
    )
  }

  return (
    <div
      className="app"
      onContextMenu={(event) => {
        if (event.target?.closest?.('.gh-notebook-clipboard')) return
        event.preventDefault()
      }}
      onCopy={(event) => {
        if (event.target?.closest?.('.gh-notebook-clipboard')) return
        event.preventDefault()
      }}
      onCut={(event) => {
        if (event.target?.closest?.('.gh-notebook-clipboard')) return
        event.preventDefault()
      }}
    >

      {/* GO HYMNAL DASHBOARD HEADER */}
      <header className="gh-topbar">
        <button ref={menuButtonRef} className="gh-menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation menu" aria-expanded={menuOpen}>
          <span></span><span></span><span></span>
        </button>
        <div className="gh-brand-title">GO <strong>HYMNAL</strong></div>
        <span className="gh-header-spacer" aria-hidden="true"></span>
      </header>

      {menuOpen && (
        <div ref={menuPanelRef} className="gh-menu-panel">
          <button onClick={() => { changeTab('Home'); setSearch(''); setMenuOpen(false) }}>⌂ <span>Home</span></button>
          <button onClick={() => { changeTab('Library'); setSearch(''); setMenuOpen(false) }}>♫ <span>Browse Hymns</span></button>
          <button onClick={() => { changeTab('Favourites'); setSearch(''); setMenuOpen(false) }}>♡ <span>Favourites</span></button>
          <button onClick={() => { changeTab('Settings'); setSearch(''); setMenuOpen(false) }}>⚙ <span>Settings</span></button>
        </div>
      )}

      {!['Home', 'Premium', 'Settings', 'Notes', 'Planner', 'Devotional', 'Acknowledgment', 'Account'].includes(activeTab) && (
        <div className="gh-search-area">
          <span>⌕</span>
          <input
            type="search"
            placeholder="Search hymn number, title or lyrics..."
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setSelectedHymn(null);
            }}
          />
          {search && <button onClick={() => setSearch('')} aria-label="Clear search">×</button>}
        </div>
      )}

      <main className="content">

        {/* SEARCH RESULTS */}
        {isSearching && !selectedHymn && (
          <section className="search-results-page">
            <div className="section-heading">
              <div>
                <span className="eyebrow">HYMN SEARCH</span>
                <h2>Search Results</h2>
              </div>
              <span>{searchResults.length} found</span>
            </div>

            <p className="search-description">
              {activeCollection
                ? `Searching within ${activeCollection.collection}`
                : 'Searching across all hymn collections'}
            </p>

            {searchResults.length > 0 ? (
              <div className="hymn-list">
                {searchResults.map((hymn, index) => (
                  <button
                    className="hymn-list-item search-result-item"
                    key={`${hymn.collection}-${hymn.number}-${index}`}
                    onClick={() => openHymn(hymn)}
                  >
                    <span className="hymn-number">{hymn.number}</span>
                    <span className="hymn-title">
                      {hymn.title}
                      <small>
                        {hymn.collectionName} · {hymn.collection}
                      </small>
                    </span>
                    <span className="hymn-arrow">›</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon">⌕</div>
                <h3>No matching hymns</h3>
                <p>
                  Try another hymn number, title or phrase from the lyrics.
                </p>
              </div>
            )}
          </section>
        )}

        {/* HYMN DETAILS */}
        {!isSearching && selectedHymn && activeCollection && (
          <HymnDetails
            hymn={selectedHymn}
            onBack={goBack}
            isFavourite={isFavourite(selectedHymn)}
            onToggleFavourite={() => toggleFavourite(selectedHymn)}
          />
        )}

        {/* REFERENCE HOME DASHBOARD */}
        {!isSearching && !selectedHymn && activeTab === 'Home' && (
          <section className="gh-dashboard">

            <div className="gh-worship-banner">
              <div className="gh-banner-sun"></div>
              <div className="gh-banner-cross">✝</div>
              <div className="gh-banner-land gh-banner-land-back"></div>
              <div className="gh-banner-land gh-banner-land-front"></div>
              <div className="gh-banner-copy">
                <span className="gh-banner-label">A HYMN OF PRAISE</span>
                <h1>Sing unto the<br/>Lord a new song...</h1>
                <p>PSALM 96:1</p>
                <span className="gh-banner-line"></span>
              </div>
            </div>

            <div className="gh-dashboard-intro">
              <div>
                <span>WELCOME TO YOUR WORSHIP SPACE</span>
                <h2>What would you like to do?</h2>
              </div>
              
            </div>

            <div className="gh-dashboard-grid">
              <button className="gh-dashboard-tile gh-tile-blue" onClick={() => { setSearch(''); changeTab('Library') }}>
                <span className="gh-dashboard-icon">♫</span>
                <strong>Browse Hymns</strong>
                <small>Explore hymn collections</small>
              </button>

              <button className="gh-dashboard-tile gh-tile-green" onClick={() => { setSearch(''); changeTab('Search') }}>
                <span className="gh-dashboard-icon">⌕</span>
                <strong>Search Hymns</strong>
                <small>Find hymns and lyrics</small>
              </button>

              <button className="gh-dashboard-tile gh-tile-purple" onClick={() => changeTab('Favourites')}>
                <span className="gh-dashboard-icon">♡</span>
                <strong>My Favourites</strong>
                <small>Your saved hymns</small>
              </button>

              <button className="gh-dashboard-tile gh-tile-orange" onClick={() => { setSearch(''); changeTab('Notes') }}>
                <span className="gh-dashboard-icon">▤</span>
                <strong>My Notes</strong>
                <small>Personal hymn notes</small>
                
              </button>

              <button className="gh-dashboard-tile gh-tile-teal" onClick={() => { setSearch(''); changeTab('Planner') }}>
                <span className="gh-dashboard-icon">☷</span>
                <strong>Worship Planner</strong>
                <small>Prepare worship sessions</small>
                
              </button>

              <button className="gh-dashboard-tile gh-tile-devotional" onClick={() => changeTab('Devotional')}>
                <span className="gh-dashboard-icon" role="img" aria-label="Bible">📖</span>
                <strong>Daily Devotional</strong>
                <small>Scripture and encouragement</small>
              </button>
              <button className="gh-dashboard-tile gh-tile-slate" onClick={() => changeTab('Settings')}>
                <span className="gh-dashboard-icon">⚙</span>
                <strong>Settings</strong>
                <small>Personalise your app</small>
              </button>
              <button className="gh-dashboard-tile gh-tile-account" onClick={() => changeTab('Account')}>
                <span className="gh-dashboard-icon">♙</span>
                <strong>My Account</strong>
                <small>View your profile and membership</small>
              </button>
            </div>

            <div className="gh-dashboard-offline">
              <span>✓</span>
              <div><strong>Ready for offline worship</strong><small>Your hymn collections are available anytime.</small></div>
            </div>

            <div className="gh-dashboard-footer">GO HYMNAL <span>Sing · Worship · Praise</span></div>
          </section>
        )}

        {/* PREMIUM CENTRE */}
        {!isSearching && !selectedHymn && activeTab === 'Premium' && (
          <section className="gh-premium-page">


            {premiumSection === 'Home' && (
              <>
                <div className="gh-premium-hero">
                  <div className="gh-premium-big-crown" role="img" aria-label="Gold crown">
                  <svg viewBox="0 0 120 100" aria-hidden="true">
                    <defs>
                      <linearGradient id="goCrownGold" x1="0" y1="0" x2="0.9" y2="1">
                        <stop offset="0" stopColor="#fff0ad"/>
                        <stop offset=".45" stopColor="#e9b83f"/>
                        <stop offset="1" stopColor="#a96c16"/>
                      </linearGradient>
                    </defs>
                    <path d="M13 34 L34 51 L47 13 L61 49 L79 13 L88 52 L108 34 L99 79 L22 79 Z" fill="url(#goCrownGold)" stroke="#9b681b" strokeWidth="3" strokeLinejoin="round"/>
                    <path d="M22 79 L99 79 L96 91 L25 91 Z" fill="#d69b2d" stroke="#9b681b" strokeWidth="2"/>
                    <path d="M24 72 L97 72" stroke="#fff0ad" strokeWidth="3" opacity=".8"/>
                    <circle cx="13" cy="32" r="6" fill="#f8d66f"/>
                    <circle cx="47" cy="12" r="6" fill="#f8d66f"/>
                    <circle cx="79" cy="12" r="6" fill="#f8d66f"/>
                    <circle cx="108" cy="32" r="6" fill="#f8d66f"/>
                    <path d="M60 57 L66 64 L60 71 L54 64 Z" fill="#a72e43" stroke="#fff0ad" strokeWidth="1.5"/>
                    <circle cx="37" cy="63" r="4" fill="#315caa"/>
                    <circle cx="84" cy="63" r="4" fill="#315caa"/>
                  </svg>
                </div>
                  <span>GO HYMNAL</span>
                  <h2>Premium</h2>
                  <p>Enrich your worship, deepen your study and organise your services.</p>
                  <div className="gh-premium-status">PREMIUM EXPERIENCE</div>
                </div>

                <h3 className="gh-premium-section-title">Explore Premium</h3>
                <div className="gh-premium-grid">
                  <button onClick={() => setPremiumSection('Hymns')}>
                    <span>♫</span><strong>Premium Hymns</strong><small>Discover more hymn collections</small>
                  </button>
                  <button onClick={() => setPremiumSection('Audio')}>
                    <span>🎧</span><strong>Audio Hymns</strong><small>Listen to hymn recordings</small>
                  </button>
                  <button onClick={() => setPremiumSection('Notes')}>
                    <span>▤</span><strong>My Notes</strong><small>Save personal reflections</small>
                  </button>
                  <button onClick={() => setPremiumSection('Playlist')}>
                    <span>☷</span><strong>Worship Planner</strong><small>Organise worship services</small>
                  </button>
                  <button onClick={() => setPremiumSection('Downloads')}>
                    <span>⇩</span><strong>Downloads</strong><small>Manage offline resources</small>
                  </button>
                </div>

                <div className="gh-premium-info">
                  Your existing free hymn collections remain available. Premium features are being developed progressively.
                </div>
              </>
            )}

            {premiumSection === 'Notes' && (
              <PremiumNotes
                key={authUser.uid}
                userId={authUser.uid}
                hymns={allHymns}
                registerBackHandler={handler => { notesBackRef.current = handler }}
                isFavourite={isFavourite}
                onToggleFavourite={toggleFavourite}
              />
            )}
            {premiumSection === 'Playlist' && <WorshipPlanner
              key={authUser.uid}
              userId={authUser.uid}
              hymns={allHymns}
              registerBackHandler={handler => { plannerBackRef.current = handler }}
            />}
            {premiumSection === 'Hymns' && (
              <PremiumHymns
                registerBackHandler={handler => {
                  premiumHymnsBackRef.current = handler
                }}
                isFavourite={isFavourite}
                onToggleFavourite={toggleFavourite}
              />
            )}

            {premiumSection === 'Audio' && (
              <div className="gh-premium-tool">
                <div className="gh-premium-tool-heading">
                  <span>LISTEN AND LEARN</span>
                  <h2>Audio Hymns</h2>
                  <p>Listen to hymn recordings and follow along with the lyrics.</p>
                </div>
                <div className="gh-premium-empty">
                  Audio playback is not yet available. This section will support recordings, playback controls and offline audio.
                </div>
              </div>
            )}

            {premiumSection === 'Downloads' && (
              <div className="gh-premium-tool">
                <div className="gh-premium-tool-heading">
                  <span>OFFLINE WORSHIP</span>
                  <h2>Downloads</h2>
                  <p>Manage downloadable hymn collections and audio resources.</p>
                </div>
                <div className="gh-premium-empty">
                  Your four existing hymn collections are already stored in the app for offline reading. Download management for additional content and audio will be developed here.
                </div>
              </div>
            )}

          </section>
        )}

        {/* LIBRARY */}
        {activeTab === 'Search' && !isSearching && !selectedHymn && (
              <section className="search-home-page">
                <span className="search-page-eyebrow">FIND A HYMN</span>
                <h2>Search Hymns</h2>
                <p>Search across RCH, SS&S, Igbo Hymns and Efik Hymns by number, title or words from the lyrics.</p>
              </section>
            )}

            {!isSearching && !selectedHymn && activeTab === 'Library' && (
          <section className="library-page">
            <div className="page-intro library-intro">
              <span className="eyebrow">EXPLORE AND DISCOVER</span>
              <h2>Your Hymn Library</h2>
              <p>
                Browse the available hymn collections and
                choose a book to begin.
              </p>
            </div>

            <div className="library-summary">
              <div>
                <strong>04</strong>
                <span>Collections</span>
              </div>
              <div>
                <strong>
                  {allHymns.length.toLocaleString()}
                </strong>
                <span>Total hymns</span>
              </div>
            </div>

            <div className="library-collection-list">
              {libraries.map((book, index) => (
                <button
                  className="library-row"
                  key={book.short}
                  onClick={() => openCollection(book.short)}
                >
                  <span className={`library-row-icon library-icon-${index}`}>
                    {book.icon}
                  </span>
                  <span className="library-row-info">
                    <strong>{book.name}</strong>
                    <small>{book.short} · Hymn collection</small>
                    <small>{book.count.toLocaleString()} hymns</small>
                  </span>
                  <span className="hymn-arrow">›</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* INDIVIDUAL COLLECTION */}
        {!isSearching && !selectedHymn && activeCollection && (
          <section className="collection-page">
            <button className="back-button" onClick={goBack}>
              ← Back
            </button>

            <div className="collection-banner">
              <span className="eyebrow">HYMN COLLECTION</span>
              <h2>{activeCollection.collection}</h2>
              <p>
                {activeCollection.abbreviation} ·{' '}
                {activeCollection.hymns.length.toLocaleString()} hymns
              </p>
            </div>

            <div className="section-heading collection-heading">
              <h2>All Hymns</h2>
              <span>{filteredHymns.length} hymns</span>
            </div>

            {filteredHymns.length > 0 ? (
              <div className="hymn-list">
                {filteredHymns.map((hymn, index) => (
                  <button
                    className="hymn-list-item"
                    key={`${hymn.number}-${index}`}
                    onClick={() => openHymn({
                      ...hymn,
                      collection: activeCollection.abbreviation,
                      collectionName: activeCollection.collection
                    })}
                  >
                    <span className="hymn-number">{hymn.number}</span>
                    <span className="hymn-title">{hymn.title}</span>
                    <span className="hymn-arrow">›</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h3>No hymns found</h3>
                <p>Try another search phrase.</p>
              </div>
            )}
          </section>
        )}

        {/* FAVOURITES */}
        {!isSearching && !selectedHymn && activeTab === 'Favourites' && (
          <section className="favourites-page">
            <div className="page-intro favourites-intro">
              <span className="eyebrow">YOUR PERSONAL COLLECTION</span>
              <h2>Favourite Hymns</h2>
              <p>
                The hymns you have saved for easy access.
              </p>
            </div>

            <div className="favourite-summary">
              <span className="favourite-summary-icon">♡</span>
              <div>
                <strong>{favourites.length}</strong>
                <small>Saved hymns</small>
              </div>
            </div>

            {favourites.length > 0 ? (
              <div className="hymn-list favourites-list">
                {favourites.map((hymn, index) => (
                  <button
                    className="hymn-list-item"
                    key={`${hymn.collection}-${hymn.number}-${index}`}
                    onClick={() => openHymn(hymn)}
                  >
                    <span className="hymn-number">{hymn.number}</span>
                    <span className="hymn-title">
                      {hymn.title}
                      <small>{hymn.collection}</small>
                    </span>
                    <span className="hymn-arrow">›</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon">♡</div>
                <h3>No favourites yet</h3>
                <p>
                  Open a hymn and tap Add to Favourites
                  to save it here.
                </p>
                <button
                  className="empty-action"
                  onClick={() => changeTab('Library')}
                >
                  Explore hymn library
                </button>
              </div>
            )}


            <div className="gh-devotional-favourites-section">
              <div className="gh-devotional-favourites-heading">
                <div>
                  <span className="eyebrow">YOUR DAILY READINGS</span>
                  <h3>Devotional Favourites</h3>
                </div>
                <strong>{devotionalFavourites.length}</strong>
              </div>
              {devotionalFavourites.length ? (
                <div className="hymn-list favourites-list">
                  {devotionalFavourites.map(item => (
                    <div className="gh-saved-devotional-row" key={item.date}>
                      <button type="button" className="gh-saved-devotional-open" onClick={() => openSavedDevotional(item.date)}>
                        <span className="gh-saved-devotional-icon">♥</span>
                        <span className="hymn-title">{item.title}<small>Devotional · {item.date}</small></span>
                        <span className="hymn-arrow">›</span>
                      </button>
                      <button type="button" className="gh-saved-devotional-remove" aria-label="Remove devotional favourite" onClick={() => toggleDevotionalFavourite(item.date, item.title)}>×</button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state gh-devotional-favourites-empty">
                  <div className="empty-icon">♡</div>
                  <h3>No favourite devotionals yet</h3>
                  <p>Open a daily devotional and tap the heart to save it here.</p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* SETTINGS */}
        {!isSearching && !selectedHymn && activeTab === 'Settings' && (
          <section className="settings-page">
            <div className="page-intro settings-intro">
              <span className="eyebrow">APPLICATION</span>
              <h2>Settings</h2>
              <p>
                Information about GO Hymnal.
              </p>
            </div>

            <div className="settings-brand-card">
              <div className="settings-brand-icon">🎵</div>
              <h3>GO HYMNAL</h3>
              <p>Hymns for worship and devotion</p>
              <span>Version 1.0.0</span>
            </div>

            <div className="settings-group theme-settings-group">
                <span className="settings-group-title">PREFERENCES</span>

                <button
                  type="button"
                  className="settings-row theme-trigger"
                  onClick={() => setShowThemeOptions(!showThemeOptions)}
                >
                  <span className="settings-row-icon">🎨</span>
                  <span className="theme-trigger-label">
                    <strong>Theme</strong>
                    <small>Choose your app appearance</small>
                  </span>
                  <span className="theme-current">
                    {themePreference === 'system'
                      ? 'System Default'
                      : themePreference === 'light' ? 'Light' : 'Dark'}
                  </span>
                  <span className="theme-chevron">
                    {showThemeOptions ? '⌃' : '›'}
                  </span>
                </button>

                {showThemeOptions && (
                  <div className="theme-options">
                    {[
                      { value: 'light', label: 'Light', icon: '☀' },
                      { value: 'dark', label: 'Dark', icon: '☾' },
                      { value: 'system', label: 'System Default', icon: '📱' }
                    ].map(option => (
                      <button
                        type="button"
                        key={option.value}
                        className={`theme-option ${themePreference === option.value ? 'selected' : ''}`}
                        onClick={() => {
                          setThemePreference(option.value)
                          setShowThemeOptions(false)
                        }}
                      >
                        <span className="theme-option-icon">{option.icon}</span>
                        <span>{option.label}</span>
                        <span className="theme-check">
                          {themePreference === option.value ? '✓' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="settings-group">
              <span className="settings-group-title">
                ABOUT THE APPLICATION
              </span>

              <div className="settings-row">
                <span className="settings-row-icon">📚</span>
                <span>
                  <strong>Hymn Collections</strong>
                  <small>RCH, SS&S, Igbo and Efik</small>
                </span>
              </div>

              <div className="settings-row">
                <span className="settings-row-icon">🏢</span>
                <span>
                  <strong>Publisher</strong>
                  <small>OGMS GLOBAL TECHNOLOGIES LTD</small>
                </span>
              </div>

              <div className="settings-row">
                <span className="settings-row-icon">ℹ</span>
                <span>
                  <strong>App Version</strong>
                  <small>1.0.0</small>
                </span>
              </div>
              <button className="settings-row settings-row-button" onClick={() => changeTab('Acknowledgment')}>
                <span className="settings-row-icon">✦</span>
                <span>
                  <strong>Acknowledgements</strong>
                </span>
                <span className="settings-row-arrow">›</span>
              </button>
            </div>

            <div className="settings-footer">
              GO Hymnal · Hymns for worship and devotion
              <span className="copyright-notice">
                © 2026 - OGMS GLOBAL TECHNOLOGIES LTD.
              </span>
            </div>
          </section>
        )}

      
        {!isSearching && !selectedHymn && activeTab === 'Account' && (
          <Account onBack={() => changeTab('Home')} />
        )}

        {!isSearching && !selectedHymn && activeTab === 'Devotional' && (
          <DailyDevotional
            hymns={allHymns}
            isFavourite={isFavourite}
            onToggleFavourite={toggleFavourite}
            isDevotionalFavourite={isDevotionalFavourite}
            onToggleDevotionalFavourite={toggleDevotionalFavourite}
            initialDateKey={devotionalInitialDate}
            registerBackHandler={handler => { devotionalBackRef.current = handler }}
          />
        )}

        {!isSearching && !selectedHymn && activeTab === 'Notes' && (
          <section className="gh-feature-page">
            <div className="gh-feature-page-heading">
              <button className="gh-feature-back" onClick={() => changeTab('Home')} aria-label="Back to Home">←</button>
              <div>
                <span className="gh-feature-eyebrow">PERSONAL WORKSPACE</span>
                <h2>My Notes</h2>
              </div>
            </div>
            <PremiumNotes
              key={authUser.uid}
              userId={authUser.uid}
              hymns={allHymns}
              registerBackHandler={handler => { notesBackRef.current = handler }}
              isFavourite={isFavourite}
              onToggleFavourite={toggleFavourite}
            />
          </section>
        )}

        {!isSearching && !selectedHymn && activeTab === 'Planner' && (
          <section className="gh-feature-page">
            <WorshipPlanner
              key={authUser.uid}
              userId={authUser.uid}
              hymns={allHymns}
              registerBackHandler={handler => { plannerBackRef.current = handler }}
            />
          </section>
        )}

        {!isSearching && !selectedHymn && activeTab === 'Acknowledgment' && (
          <section className="acknowledgment-page">
            <div className="gh-feature-page-heading">
              
              <div>
                <span className="gh-feature-eyebrow">ABOUT THE APPLICATION</span>
                <h2>Acknowledgements</h2>
              </div>
            </div>
            <article className="acknowledgment-card">
              <p>
                GO Hymnal gratefully acknowledges the Christian hymn writers,
                composers, translators, editors, publishers, churches and other
                contributors whose work has enriched Christian worship across
                generations and communities.
              </p>
              <p>
                The hymn collections presented in this application include
                RCH Hymns, Sacred Songs and Solos (SS&amp;S), Igbo Hymns and
                Efik Hymns. We recognise and appreciate the historical
                contributors and sources associated with these collections,
                including those whose identities and contributions are
                documented in the available records.
              </p>
              <h3>Copyright and permissions</h3>
              <p>
                OGMS GLOBAL TECHNOLOGIES LTD does not claim authorship or
                ownership of hymn texts, musical compositions, translations,
                arrangements or compilations belonging to other authors,
                composers, translators, publishers or rights holders. Some
                materials may be protected by copyright or other intellectual
                property rights.
              </p>
              <p>
                Formal permissions or licences have not been obtained for all
                materials included in this application. The copyright and
                permission status may differ from one hymn or collection to
                another. Inclusion in GO Hymnal should therefore not be
                understood as a claim that every item is in the public domain
                or that permission has been secured for every item.
              </p>
              <p>
                Authors, publishers and other rights holders who identify
                material requiring additional attribution, clarification,
                permission or review are welcome to contact us with relevant
                information. We will review such concerns and take appropriate
                action in accordance with applicable law.
              </p>
              <h3>Our commitment</h3>
              <p>
                Our aim is to support worship and devotion, preserve access to
                valuable Christian hymn traditions, improve attribution where
                information is available, and respond responsibly to
                legitimate concerns raised by contributors and rights holders.
              </p>
              <p className="acknowledgment-publisher">
                Published by<br />
                <strong>OGMS GLOBAL TECHNOLOGIES LTD</strong>
              </p>
            </article>
          </section>
        )}

      </main>

      {/* REFERENCE BOTTOM NAVIGATION */}
      <nav className="bottom-nav gh-bottom-nav">
        <button className={`nav-item ${activeTab === 'Home' ? 'active' : ''}`} onClick={() => { changeTab('Home'); setSearch('') }}>
          <span>⌂</span>Home
        </button>
        <button className={`nav-item ${activeTab === 'Favourites' ? 'active' : ''}`} onClick={() => { changeTab('Favourites'); setSearch('') }}>
          <span>♡</span>Favourites
        </button>
        <button className={`nav-item ${activeTab === 'Planner' ? 'active' : ''}`} onClick={() => { setSearch(''); changeTab('Planner') }}>
          <span>☷</span>Worship Planner
        </button>
        <button className={`nav-item ${activeTab === 'Settings' ? 'active' : ''}`} onClick={() => { changeTab('Settings'); setSearch('') }}>
          <span>⚙</span>Settings
        </button>
      </nav>
    </div>
  )
}

export default App
