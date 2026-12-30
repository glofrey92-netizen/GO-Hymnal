import { useEffect, useRef, useState } from 'react'
import webBibleBooks from './data/webBibleBooks.json'
import dailyDevotionals from './data/dailyDevotionals.js'
import HymnDetails from './HymnDetails.jsx'

const bibleBookLoaders = import.meta.glob('./data/webBible/books/*.json')

function DailyDevotional({ hymns, isFavourite, onToggleFavourite, registerBackHandler }) {
  const [screen, setScreen] = useState('devotional')
  const [bibleData, setBibleData] = useState(null)
  const [bibleLoading, setBibleLoading] = useState(false)
  const [bibleError, setBibleError] = useState('')
  const [activeReference, setActiveReference] = useState(null)
  const [activeHymn, setActiveHymn] = useState(null)
  const [selectedDate, setSelectedDate] = useState(() => new Date())
  const backHandlerRef = useRef(null)

  const dateKey = `${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`
  const devotional = dailyDevotionals.find(item => item.date === dateKey) || null

  const moveDate = amount => {
    setSelectedDate(current => {
      const next = new Date(current)
      next.setDate(next.getDate() + amount)
      return next
    })
  }

  useEffect(() => {
    backHandlerRef.current = () => {
      if (screen === 'bible' || screen === 'hymn') {
        setScreen('devotional')
        return true
      }
      return false
    }
  }, [screen])

  useEffect(() => {
    registerBackHandler?.(() => backHandlerRef.current?.() || false)
    return () => registerBackHandler?.(null)
  }, [registerBackHandler])

  const openBible = async (reference, focusVerse = null) => {
    const book = webBibleBooks.find(
      item => item.name.toLowerCase() === reference.book.toLowerCase()
    )

    if (!book) {
      setBibleError('This Bible book is not available.')
      setScreen('bible')
      return
    }

    setActiveReference({
      ...reference,
      bookId: book.id,
      focusVerse
    })
    setBibleData(null)
    setBibleError('')
    setBibleLoading(true)
    setScreen('bible')

    const key = `./data/webBible/books/${book.id}.json`
    const loader = bibleBookLoaders[key]

    if (!loader) {
      setBibleError('This Bible book is not available offline.')
      setBibleLoading(false)
      return
    }

    try {
      const module = await loader()
      setBibleData(module.default)
    } catch {
      setBibleError('The Bible passage could not be loaded.')
    } finally {
      setBibleLoading(false)
    }
  }

  const openDevotionalHymn = () => {
    if (!devotional?.hymn) return

    const hymn = hymns.find(item =>
      item.collection === devotional.hymn.collection &&
      String(item.number) === String(devotional.hymn.number)
    )

    if (hymn) {
      setActiveHymn(hymn)
      setScreen('hymn')
    }
  }

  const chapterVerses = activeReference && bibleData
    ? bibleData.chapters?.[String(activeReference.chapter)] || []
    : []

  const selectedVerses = activeReference
    ? chapterVerses.filter(verse =>
        verse.verse >= activeReference.startVerse &&
        verse.verse <= activeReference.endVerse
      )
    : []

  const displayedDate = selectedDate.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  if (screen === 'hymn') {
    return (
      <section className="gh-feature-page gh-devotional-page gh-devotional-hymn-screen">
        <div className="gh-feature-page-heading">
          <button
            className="gh-feature-back"
            onClick={() => setScreen('devotional')}
            aria-label="Back to devotional"
          >
            ←
          </button>
          <div>
            <span className="gh-feature-eyebrow">DAILY DEVOTIONAL · HYMN</span>
            <h2>Hymn presentation</h2>
          </div>
        </div>

        <HymnDetails
          hymn={activeHymn}
          onBack={() => setScreen('devotional')}
          backLabel="Back to devotional"
          isFavourite={activeHymn ? isFavourite(activeHymn) : false}
          onToggleFavourite={() => activeHymn && onToggleFavourite(activeHymn)}
        />
      </section>
    )
  }

  if (screen === 'bible') {
    return (
      <section className="gh-feature-page gh-devotional-page">
        <div className="gh-feature-page-heading">
          <button
            className="gh-feature-back"
            onClick={() => setScreen('devotional')}
            aria-label="Back to devotional"
          >
            ←
          </button>
          <div>
            <span className="gh-feature-eyebrow">DAILY DEVOTIONAL · SCRIPTURE</span>
            <h2>{activeReference?.book} {activeReference?.chapter}</h2>
          </div>
        </div>

        <div className="gh-devotional-bible-reference">
          {activeReference?.reference}
          <small>Offline Bible · World English Bible</small>
        </div>

        {bibleLoading && <p className="gh-devotional-message">Loading Scripture...</p>}
        {bibleError && <p className="gh-devotional-message">{bibleError}</p>}

        {!bibleLoading && !bibleError && (
          <div className="gh-devotional-bible-text">
            {selectedVerses.length === 0
              ? <p>The requested passage could not be found.</p>
              : selectedVerses.map(verse => (
                  <p
                    key={verse.verse}
                    className={
                      verse.verse === activeReference.focusVerse
                        ? 'gh-devotional-focused-verse'
                        : ''
                    }
                  >
                    <strong>{verse.verse}</strong> {verse.text}
                  </p>
                ))
            }
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="gh-feature-page gh-devotional-page">
      <div className="gh-feature-page-heading">
        <span
              className="gh-feature-back"
              aria-hidden="true"
            >
              ✦
            </span>
        <div>
          <span className="gh-feature-eyebrow">GROW IN FAITH DAILY</span>
          <h2>Daily Devotional</h2>
        </div>
      </div>

      <article className="gh-devotional-content">
        <div className="gh-devotional-date-navigation">
          <button onClick={() => moveDate(-1)} aria-label="Previous day">← Previous</button>
          <strong>{displayedDate}</strong>
          <button onClick={() => moveDate(1)} aria-label="Next day">Next →</button>
        </div>

        {!devotional ? (
          <div className="gh-devotional-unavailable">
            <div className="gh-devotional-hero-symbol">✦</div>
            <h3>This day's devotional is being prepared.</h3>
            <p>Choose another date to read an available reflection.</p>
            <button onClick={() => setSelectedDate(new Date())}>Return to today</button>
          </div>
        ) : <>
        <div className="gh-devotional-hero">
          <span className="gh-devotional-hero-label">
            {dateKey === `${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}` ? "TODAY'S REFLECTION" : "DAILY REFLECTION"}
          </span>
          <div className="gh-devotional-hero-symbol">✦</div>
          <h1>{devotional.title}</h1>
          <p>{displayedDate}</p>
          <span className="gh-devotional-theme">{devotional.theme}</span>
        </div>

        <div className="gh-devotional-section">
          <span className="gh-devotional-eyebrow">BIBLE PASSAGE FOR TODAY</span>
          <button
            className="gh-devotional-scripture-link"
            onClick={() => openBible(devotional.passage)}
          >
            <span>{devotional.passage.reference}</span>
            <span>Read passage →</span>
          </button>
        </div>

        <div className="gh-devotional-key-verse">
          <span className="gh-devotional-eyebrow">KEY VERSE</span>
          <button
            onClick={() =>
              openBible(
                devotional.passage,
                devotional.keyVerse.verse
              )
            }
          >
            “{devotional.keyVerse.text}”
          </button>
          <strong>{devotional.keyVerse.reference} ↗</strong>
        </div>

        <div className="gh-devotional-section">
          <span className="gh-devotional-eyebrow">DAILY REFLECTION</span>
          <p>{devotional.reflection}</p>
        </div>

        <div className="gh-devotional-encouragement">
          <span className="gh-devotional-eyebrow">CARRY THIS WITH YOU</span>
          <p>{devotional.encouragement}</p>
        </div>

        <div className="gh-devotional-section">
          <span className="gh-devotional-eyebrow">PRAYER FOR TODAY</span>
          <p>{devotional.prayer}</p>
        </div>

        <div className="gh-devotional-hymn">
          <span className="gh-devotional-eyebrow">DEVOTIONAL HYMN</span>
          <div className="gh-devotional-hymn-icon">♫</div>
          <div>
            <strong>{devotional.hymn.title}</strong>
            <small>{devotional.hymn.collection} · Hymn {devotional.hymn.number}</small>
          </div>
          <button onClick={openDevotionalHymn}>
            Open hymn →
          </button>
        </div>

        <p className="gh-devotional-footer">
          GO Hymnal · Hymns for worship and devotion
        </p>
        </>}
      </article>
    </section>
  )
}

export default DailyDevotional
