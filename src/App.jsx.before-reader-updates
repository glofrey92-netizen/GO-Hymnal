import { useState } from 'react'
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

  const saveFavourites = (updated) => {
    setFavourites(updated)
    localStorage.setItem('go-hymnal-favourites', JSON.stringify(updated))
  }

  const isFavourite = (hymn) =>
    favourites.some((item) =>
      item.collection === hymn.collection &&
      String(item.number) === String(hymn.number)
    )

  const toggleFavourite = (hymn) => {
    const exists = isFavourite(hymn)
    const updated = exists
      ? favourites.filter((item) =>
          !(item.collection === hymn.collection &&
            String(item.number) === String(hymn.number))
        )
      : [...favourites, hymn]

    saveFavourites(updated)
  }

  const libraries = collections.map((collection) => ({
    name: collection.collection,
    short: collection.abbreviation,
    description: collection.collection,
    icon: collection.abbreviation === 'RCH' ? '📖' : '🎼'
  }))

  const activeCollection = collections.find(
    (collection) => collection.abbreviation === activeTab
  )

  const filteredLibraries = libraries.filter((book) =>
    `${book.name} ${book.short}`
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  const filteredHymns = activeCollection?.hymns?.filter((hymn) =>
    `${hymn.number} ${hymn.title} ${hymn.verses?.join(' ')} ${hymn.chorus || ''} ${hymn.refrain || ''}`
      .toLowerCase()
      .includes(search.toLowerCase())
  ) || []

  return (
    <div className="app">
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
            onChange={(event) => {
              setSearch(event.target.value)
              if (activeTab === 'Home') setActiveTab('Library')
              setSelectedHymn(null)
            }}
          />
        </div>
      </header>

      <main className="content">
        {activeTab === 'Home' && (
          <>
            <div className="section-heading">
              <h2>Hymn Collections</h2>
              <span>Explore library</span>
            </div>

            <div className="library-grid">
              {libraries.map((book) => (
                <button
                  className="library-card"
                  key={book.short}
                  onClick={() => {
                    setActiveTab(book.short)
                    setSearch('')
                    setSelectedHymn(null)
                  }}
                >
                  <div className="book-icon">{book.icon}</div>
                  <h3>{book.short}</h3>
                  <p>{book.description}</p>
                </button>
              ))}
            </div>

            <div className="feature-card">
              <h3>Your hymnal, wherever you go</h3>
              <p>
                Access your hymn collections, find songs
                quickly and keep your favourite hymns
                close at hand.
              </p>
            </div>
          </>
        )}

        {activeTab === 'Library' && (
          <>
            <div className="section-heading">
              <h2>Hymn Library</h2>
              <span>{filteredLibraries.length} collections</span>
            </div>

            <div className="library-grid">
              {filteredLibraries.map((book) => (
                <button
                  className="library-card"
                  key={book.short}
                  onClick={() => {
                    setActiveTab(book.short)
                    setSearch('')
                    setSelectedHymn(null)
                  }}
                >
                  <div className="book-icon">{book.icon}</div>
                  <h3>{book.short}</h3>
                  <p>{book.name}</p>
                </button>
              ))}
            </div>

            {filteredLibraries.length === 0 && (
              <div className="feature-card">
                <h3>No collection found</h3>
                <p>Try searching for RCH or SS&S.</p>
              </div>
            )}
          </>
        )}

        {activeCollection && (
          <>
            {selectedHymn ? (
              <HymnDetails
                hymn={selectedHymn}
                onBack={() => setSelectedHymn(null)}
                isFavourite={isFavourite(selectedHymn)}
                onToggleFavourite={() => toggleFavourite(selectedHymn)}
              />
            ) : (
              <>
                <button
                  className="back-button"
                  onClick={() => {
                    setActiveTab('Library')
                    setSearch('')
                  }}
                >
                  ← Back to library
                </button>

                <div className="section-heading">
                  <h2>{activeCollection.collection}</h2>
                  <span>{filteredHymns.length} hymns</span>
                </div>

                {filteredHymns.length > 0 ? (
                  <div className="hymn-list">
                    {filteredHymns.map((hymn, index) => (
                      <button
                        className="hymn-list-item"
                        key={`${hymn.number}-${index}`}
                        onClick={() => setSelectedHymn({ ...hymn, collection: activeCollection.abbreviation })}
                      >
                        <span className="hymn-number">
                          {hymn.number}
                        </span>
                        <span className="hymn-title">
                          {hymn.title}
                        </span>
                        <span className="hymn-arrow">›</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="feature-card">
                    <h3>No hymns added yet</h3>
                    <p>
                      The {activeCollection.collection} collection
                      is ready. Its hymns will appear here when
                      the collection data is added.
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activeTab === 'Favourites' && (
          <>
            <div className="section-heading">
              <h2>Your Favourite Hymns</h2>
              <span>{favourites.length} saved</span>
            </div>

            {favourites.length > 0 ? (
              <div className="hymn-list">
                {favourites.map((hymn, index) => (
                  <button
                    className="hymn-list-item"
                    key={`${hymn.collection}-${hymn.number}-${index}`}
                    onClick={() => {
                      setActiveTab(hymn.collection)
                      setSelectedHymn(hymn)
                    }}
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
              <div className="feature-card">
                <h3>No favourites yet</h3>
                <p>Open a hymn and tap Add to Favourites to save it here.</p>
              </div>
            )}
          </>
        )}

        {activeTab === 'Settings' && (
          <div className="feature-card">
            <h3>Settings</h3>
            <p>GO Hymnal</p>
            <p>Publisher: OGMS GLOBAL TECHNOLOGIES LTD</p>
            <p>Version 1.0.0</p>
          </div>
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={`nav-item ${activeTab === 'Home' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('Home')
            setSearch('')
            setSelectedHymn(null)
          }}
        >
          <span>⌂</span>
          Home
        </button>

        <button
          className={`nav-item ${
            activeTab === 'Library' ||
            activeCollection ? 'active' : ''
          }`}
          onClick={() => {
            setActiveTab('Library')
            setSearch('')
            setSelectedHymn(null)
          }}
        >
          <span>▤</span>
          Library
        </button>

        <button
          className={`nav-item ${activeTab === 'Favourites' ? 'active' : ''}`}
          onClick={() => setActiveTab('Favourites')}
        >
          <span>♡</span>
          Favourites
        </button>

        <button
          className={`nav-item ${activeTab === 'Settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('Settings')}
        >
          <span>⚙</span>
          Settings
        </button>
      </nav>
    </div>
  )
}

export default App
