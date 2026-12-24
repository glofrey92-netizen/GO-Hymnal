import { useState, useEffect, useRef } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import './App.css'
import collections from './data/collections.js'
import HymnDetails from './HymnDetails.jsx'

function App() {
  const [activeTab, setActiveTab] = useState('Home')
  const [search, setSearch] = useState('')
  const [selectedHymn, setSelectedHymn] = useState(null)

  const [favourites, setFavourites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('go-hymnal-favourites')) || []
    } catch {
      return []
    }
  })

  // Navigation history
  const historyRef = useRef([])
  const restoringRef = useRef(false)
  const currentPageRef = useRef({ activeTab, selectedHymn, search })

  useEffect(() => {
    const previous = currentPageRef.current

    if (restoringRef.current) {
      restoringRef.current = false
    } else if (
      previous.activeTab !== activeTab ||
      previous.selectedHymn !== selectedHymn
    ) {
      historyRef.current.push(previous)
    }

    currentPageRef.current = { activeTab, selectedHymn, search }
  }, [activeTab, selectedHymn, search])

  const goBack = () => {
    const previous = historyRef.current.pop()

    if (previous) {
      restoringRef.current = true
      setActiveTab(previous.activeTab)
      setSelectedHymn(previous.selectedHymn)
      setSearch(previous.search)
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
    setFavourites(updated)
    localStorage.setItem('go-hymnal-favourites', JSON.stringify(updated))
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
    setSearch('')
    setActiveTab(hymn.collection)
    setSelectedHymn(hymn)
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

  return (
    <div className="app">

      {/* SHARED HEADER */}
      <header className="header">
        <div className="brand">
          <div className="brand-icon">🎵</div>
          <div>
            <h1>GO HYMNAL</h1>
            <p>Hymns for worship and devotion</p>
          </div>
        </div>

        <div className="welcome">
          <h2>Welcome to GO Hymnal</h2>
          <p>
            Explore your favourite hymns, songs and
            spiritual treasures in one place.
          </p>
        </div>

        <div className="search-area">
          <span>⌕</span>
          <input
            type="search"
            placeholder="Search hymn number, title or lyrics..."
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setSelectedHymn(null)
            }}
          />
          {search && (
            <button
              className="clear-search"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>
      </header>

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

        {/* HOME */}
        {!isSearching && !selectedHymn && activeTab === 'Home' && (
          <section className="home-page">
            <div className="section-heading">
              <div>
                <span className="eyebrow">YOUR WORSHIP LIBRARY</span>
                <h2>Hymn Collections</h2>
              </div>
              <span>4 collections</span>
            </div>

            <div className="library-grid">
              {libraries.map(book => (
                <button
                  className="library-card"
                  key={book.short}
                  onClick={() => openCollection(book.short)}
                >
                  <div className="book-icon">{book.icon}</div>
                  <h3>{book.short}</h3>
                  <p>{book.name}</p>
                  <span className="collection-count">
                    {book.count.toLocaleString()} hymns
                  </span>
                </button>
              ))}
            </div>

            <div className="feature-card home-feature">
              <span className="eyebrow">MADE FOR WORSHIP</span>
              <h3>Your hymnal, wherever you go</h3>
              <p>
                Access your hymn collections, find songs quickly
                and keep your favourite hymns close at hand.
              </p>
            </div>
          </section>
        )}

        {/* LIBRARY */}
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
                    onClick={() => setSelectedHymn({
                      ...hymn,
                      collection: activeCollection.abbreviation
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
            </div>

            <div className="settings-footer">
              GO Hymnal · Hymns for worship and devotion
            </div>
          </section>
        )}

      </main>

      {/* BOTTOM NAVIGATION */}
      <nav className="bottom-nav">
        <button
          className={`nav-item ${activeTab === 'Home' ? 'active' : ''}`}
          onClick={() => {
            changeTab('Home')
            setSearch('')
          }}
        >
          <span>⌂</span>
          Home
        </button>

        <button
          className={`nav-item ${
            activeTab === 'Library' || activeCollection ? 'active' : ''
          }`}
          onClick={() => {
            changeTab('Library')
            setSearch('')
          }}
        >
          <span>▤</span>
          Library
        </button>

        <button
          className={`nav-item ${activeTab === 'Favourites' ? 'active' : ''}`}
          onClick={() => {
            changeTab('Favourites')
            setSearch('')
          }}
        >
          <span>♡</span>
          Favourites
        </button>

        <button
          className={`nav-item ${activeTab === 'Settings' ? 'active' : ''}`}
          onClick={() => {
            changeTab('Settings')
            setSearch('')
          }}
        >
          <span>⚙</span>
          Settings
        </button>
      </nav>
    </div>
  )
}

export default App
