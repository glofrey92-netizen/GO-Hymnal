import { useEffect, useRef, useState } from 'react'
import HymnDetails from './HymnDetails.jsx'
import webBibleBooks from './data/webBibleBooks.json'

const bibleBookLoaders = import.meta.glob('./data/webBible/books/*.json')
const STORAGE_KEY = 'go-hymnal-premium-notes'

function parseBibleReference(value) {
  if (!value || typeof value !== 'string') return null

  const match = value.trim().replace(/[.]$/, '').match(
    /^(.+?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?$/
  )

  if (!match) return null

  let bookName = match[1].trim().replace(/\s+/g, ' ')
  if (bookName.toLowerCase() === 'psalm') bookName = 'Psalms'
  if (bookName.toLowerCase() === 'song of songs') bookName = 'Song of Solomon'

  const book = webBibleBooks.find(
    item => item.name.toLowerCase() === bookName.toLowerCase()
  )

  if (!book) return null

  const chapter = Number(match[2])
  const startVerse = match[3] ? Number(match[3]) : null
  const endVerse = match[4] ? Number(match[4]) : startVerse

  if (chapter < 1 || chapter > book.chapter_count) return null
  if (startVerse !== null && startVerse < 1) return null
  if (endVerse !== null && endVerse < startVerse) return null

  return {
    type: 'bible',
    bookId: book.id,
    bookName: book.name,
    chapter,
    startVerse,
    endVerse,
    reference: `${book.name} ${chapter}${startVerse ? `:${startVerse}${endVerse !== startVerse ? `–${endVerse}` : ''}` : ''}`
  }
}

function getHymnText(hymn) {
  return [
    hymn.number,
    hymn.title,
    ...(hymn.verses || []),
    ...(hymn.choruses || []),
    hymn.chorus,
    hymn.refrain
  ].filter(Boolean).join(' ').toLowerCase()
}

function loadNotes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function PremiumNotes({
  hymns = [],
  registerBackHandler,
  isFavourite,
  onToggleFavourite
}) {
  const [notes, setNotes] = useState(loadNotes)
  const [screen, setScreen] = useState('list')
  const [selectedNoteId, setSelectedNoteId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState('Personal Reflection')
  const [referenceInput, setReferenceInput] = useState('')
  const [attachedReferences, setAttachedReferences] = useState([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All Notes')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeHymn, setActiveHymn] = useState(null)
  const [activeBible, setActiveBible] = useState(null)
  const [bibleData, setBibleData] = useState(null)
  const [bibleLoading, setBibleLoading] = useState(false)
  const [bibleError, setBibleError] = useState('')
  const [notice, setNotice] = useState('')

  const navigationRef = useRef(null)

  const selectedNote = notes.find(note => note.id === selectedNoteId) || null

  const saveNotes = updated => {
    setNotes(updated)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  }

  const openNewNote = () => {
    setEditingId(null)
    setTitle('')
    setSubtitle('')
    setContent('')
    setCategory('Personal Reflection')
    setReferenceInput('')
    setAttachedReferences([])
    setScreen('editor')
  }

  const openEditNote = note => {
    setEditingId(note.id)
    setTitle(note.title || '')
    setSubtitle(note.subtitle || '')
    setContent(note.text || '')
    setCategory(note.category || 'Personal Reflection')
    setReferenceInput(note.reference || '')
    setAttachedReferences(Array.isArray(note.references) ? note.references : [])
    setScreen('editor')
  }

  const saveNote = event => {
    event.preventDefault()

    const cleanTitle = title.trim()
    const cleanContent = content.trim()

    if (!cleanTitle || !cleanContent) return

    const now = new Date().toLocaleString()
    const existing = notes.find(note => note.id === editingId)

    const record = {
      ...(existing || {}),
      id: editingId ?? Date.now(),
      title: cleanTitle,
      subtitle: subtitle.trim(),
      text: cleanContent,
      reference: referenceInput.trim(),
      references: attachedReferences,
      category,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    }

    saveNotes(
      editingId !== null
        ? notes.map(note => note.id === editingId ? record : note)
        : [record, ...notes]
    )

    setSelectedNoteId(record.id)
    setScreen('detail')
  }

  const deleteNote = id => {
    if (!window.confirm('Delete this note permanently?')) return
    saveNotes(notes.filter(note => note.id !== id))
    setSelectedNoteId(null)
    setScreen('list')
  }

  const addReference = reference => {
    const key = reference.type === 'hymn'
      ? `hymn-${reference.collection}-${reference.number}`
      : `bible-${reference.reference}`

    const exists = attachedReferences.some(item => {
      const itemKey = item.type === 'hymn'
        ? `hymn-${item.collection}-${item.number}`
        : `bible-${item.reference}`
      return itemKey === key
    })

    if (!exists) setAttachedReferences(previous => [...previous, reference])
    setReferenceInput(reference.type === 'hymn'
      ? `${reference.collection || ''} ${reference.number} ${reference.title || ''}`.trim()
      : reference.reference
    )
    setSuggestionsOpen(false)
  }

  const removeReference = index => {
    setAttachedReferences(previous => previous.filter((_, i) => i !== index))
  }

  const query = referenceInput.trim().toLowerCase()

  const hymnSuggestions = query.length >= 1
    ? hymns.filter(hymn => getHymnText(hymn).includes(query)).slice(0, 7)
    : []

  const parsedBible = parseBibleReference(referenceInput)

  const matchingBooks = query.length >= 2
    ? webBibleBooks.filter(book => book.name.toLowerCase().includes(query)).slice(0, 5)
    : []

  const bibleSuggestions = parsedBible
    ? [parsedBible]
    : matchingBooks.map(book => ({
        type: 'bible',
        bookId: book.id,
        bookName: book.name,
        chapter: 1,
        startVerse: null,
        endVerse: null,
        reference: `${book.name} 1`
      }))

  const hasSuggestions = hymnSuggestions.length > 0 || bibleSuggestions.length > 0

  const openHymnReference = reference => {
    const hymn = hymns.find(item =>
      String(item.number) === String(reference.number) &&
      (!reference.collection || item.collection === reference.collection)
    )

    if (!hymn) {
      setNotice('This hymn is not available in the current collection data.')
      return
    }

    setActiveHymn(hymn)
    setScreen('hymn')
  }

  const openBibleReference = async reference => {
    setActiveBible(reference)
    setBibleData(null)
    setBibleError('')
    setBibleLoading(true)
    setScreen('bible')

    const key = `./data/webBible/books/${reference.bookId}.json`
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

  const goToPreviousScreen = () => {
    if (screen === 'hymn' || screen === 'bible') {
      setScreen('detail')
      setActiveHymn(null)
      setActiveBible(null)
      return true
    }

    if (screen === 'editor') {
      setScreen(editingId !== null || selectedNoteId !== null ? 'detail' : 'list')
      return true
    }

    if (screen === 'detail') {
      setScreen('list')
      setSelectedNoteId(null)
      return true
    }

    return false
  }

  navigationRef.current = goToPreviousScreen

  useEffect(() => {
    if (registerBackHandler) {
      registerBackHandler(() => navigationRef.current?.() || false)
      return () => registerBackHandler(null)
    }
  }, [registerBackHandler])

  const visibleNotes = notes.filter(note => {
    const noteTitle = note.title || 'Untitled note'
    const noteText = note.text || ''
    const noteSubtitle = note.subtitle || ''
    const noteCategory = note.category || 'Personal Reflection'
    const searchText = search.trim().toLowerCase()

    const matchesSearch = !searchText ||
      noteTitle.toLowerCase().includes(searchText) ||
      noteSubtitle.toLowerCase().includes(searchText) ||
      noteText.toLowerCase().includes(searchText) ||
      (note.reference || '').toLowerCase().includes(searchText)

    return matchesSearch &&
      (filter === 'All Notes' || noteCategory === filter)
  })

  const openReference = reference => {
    if (reference.type === 'hymn') openHymnReference(reference)
    else if (reference.type === 'bible') openBibleReference(reference)
  }

  if (screen === 'hymn' && activeHymn) {
    return (
      <div className="gh-premium-tool gh-notebook">
        <HymnDetails
          hymn={activeHymn}
          onBack={() => setScreen('detail')}
          isFavourite={isFavourite ? isFavourite(activeHymn) : false}
          onToggleFavourite={() => onToggleFavourite?.(activeHymn)}
        />
      </div>
    )
  }

  if (screen === 'bible' && activeBible) {
    const chapterVerses = bibleData?.chapters?.[String(activeBible.chapter)] || []
    const selectedVerses = chapterVerses.filter(verse =>
      activeBible.startVerse === null ||
      (verse.verse >= activeBible.startVerse &&
        verse.verse <= (activeBible.endVerse || activeBible.startVerse))
    )

    return (
      <div className="gh-premium-tool gh-notebook">
        <button className="gh-notebook-back" onClick={() => setScreen('detail')}>
          ← Back to note
        </button>
        <div className="gh-premium-tool-heading">
          <span>OFFLINE BIBLE</span>
          <h2>{activeBible.reference}</h2>
          <p>Passage from the Bible stored on this device.</p>
        </div>

        {bibleLoading && <p>Loading passage...</p>}
        {bibleError && <p>{bibleError}</p>}
        {!bibleLoading && !bibleError && (
          <div className="gh-notebook-bible-text">
            {selectedVerses.length === 0
              ? <p>The requested verses were not found in this chapter.</p>
              : selectedVerses.map(verse => (
                  <p key={verse.verse}>
                    <strong>{verse.verse}</strong> {verse.text}
                  </p>
                ))
            }
          </div>
        )}
      </div>
    )
  }

  if (screen === 'detail' && selectedNote) {
    const noteReferences = Array.isArray(selectedNote.references)
      ? selectedNote.references
      : []

    return (
      <div className="gh-premium-tool gh-notebook">
        <button className="gh-notebook-back" onClick={() => {
          setScreen('list')
          setSelectedNoteId(null)
        }}>
          ← Notebook
        </button>

        <div className="gh-premium-tool-heading">
          <span>{selectedNote.category || 'PERSONAL REFLECTION'}</span>
          <h2>{selectedNote.title || 'Untitled note'}</h2>
          {selectedNote.subtitle && <p>{selectedNote.subtitle}</p>}
          <small>{selectedNote.updatedAt || selectedNote.createdAt || ''}</small>
        </div>

        <div className="gh-notebook-full-content">
          {selectedNote.text}
        </div>

        {(noteReferences.length > 0 || selectedNote.reference) && (
          <section className="gh-notebook-attached">
            <h3>Attached references</h3>
            {noteReferences.map((reference, index) => (
              <button
                type="button"
                key={`${reference.type}-${index}`}
                onClick={() => openReference(reference)}
              >
                <span>{reference.type === 'hymn' ? '♫' : '▤'}</span>
                {reference.type === 'hymn'
                  ? `${reference.collection || 'Hymn'} ${reference.number} · ${reference.title || ''}`
                  : reference.reference}
                <span>›</span>
              </button>
            ))}
            {noteReferences.length === 0 && (
              <p>{selectedNote.reference}</p>
            )}
          </section>
        )}

        <div className="gh-notebook-detail-actions">
          <button onClick={() => openEditNote(selectedNote)}>Edit Note</button>
          <button className="gh-notebook-delete" onClick={() => deleteNote(selectedNote.id)}>
            Delete Note
          </button>
        </div>
      </div>
    )
  }

  if (screen === 'editor') {
    return (
      <div className="gh-premium-tool gh-notebook">
        <button className="gh-notebook-back" onClick={goToPreviousScreen}>
          ← Back
        </button>

        <div className="gh-premium-tool-heading gh-notebook-editor-heading">
          <span>PERSONAL STUDY</span>
          <h2>{editingId !== null ? 'Edit Note' : 'New Note'}</h2>
          <p>Record a reflection, study insight or worship thought.</p>
        </div>

        <form className="gh-premium-form gh-notebook-form" onSubmit={saveNote}>
          <label htmlFor="premium-note-title">Note title</label>
          <input
            id="premium-note-title"
            value={title}
            onChange={event => setTitle(event.target.value)}
            placeholder="Give your note a title..."
            required
          />

          <label htmlFor="premium-note-subtitle">Subtitle</label>
          <input
            id="premium-note-subtitle"
            value={subtitle}
            onChange={event => setSubtitle(event.target.value)}
            placeholder="Add a short description (optional)"
          />

          <label htmlFor="premium-note-category">Category</label>
          <select
            id="premium-note-category"
            value={category}
            onChange={event => setCategory(event.target.value)}
          >
            <option>Personal Reflection</option>
            <option>Hymn Reflection</option>
            <option>Bible Study</option>
          </select>

          <label htmlFor="premium-note-reference">
            Hymn or Bible reference (optional)
          </label>
          <input
            id="premium-note-reference"
            value={referenceInput}
            onChange={event => {
              setReferenceInput(event.target.value)
              setSuggestionsOpen(true)
            }}
            onFocus={() => setSuggestionsOpen(true)}
            placeholder="Search hymn number, title, lyrics or Bible reference"
            autoComplete="off"
          />

          {suggestionsOpen && query.length > 0 && (
            <div className="gh-notebook-suggestions">
              {hymnSuggestions.map((hymn, index) => (
                <button
                  type="button"
                  key={`hymn-${hymn.collection}-${hymn.number}-${index}`}
                  onClick={() => addReference({
                    type: 'hymn',
                    number: hymn.number,
                    title: hymn.title,
                    collection: hymn.collection,
                    collectionName: hymn.collectionName
                  })}
                >
                  <strong>♫ {hymn.collection || 'Hymn'} {hymn.number}</strong>
                  <span>{hymn.title}</span>
                  <small>Hymn</small>
                </button>
              ))}

              {bibleSuggestions.map(reference => (
                <button
                  type="button"
                  key={`bible-${reference.reference}`}
                  onClick={() => addReference(reference)}
                >
                  <strong>▤ {reference.reference}</strong>
                  <span>Bible passage</span>
                  <small>Bible</small>
                </button>
              ))}

              {!hasSuggestions && (
                <p>No matching hymn or Bible reference found.</p>
              )}
            </div>
          )}

          {attachedReferences.length > 0 && (
            <div className="gh-notebook-selected-references">
              <small>Selected references</small>
              {attachedReferences.map((reference, index) => (
                <div key={`${reference.type}-${index}`}>
                  <span>
                    {reference.type === 'hymn'
                      ? `${reference.collection || 'Hymn'} ${reference.number} · ${reference.title || ''}`
                      : reference.reference}
                  </span>
                  <button type="button" onClick={() => removeReference(index)}>×</button>
                </div>
              ))}
            </div>
          )}

          <label htmlFor="premium-note-input">Your note</label>
          <textarea
            id="premium-note-input"
            value={content}
            onChange={event => setContent(event.target.value)}
            placeholder="Write your reflection, study note or worship thought..."
            rows="9"
            required
          />

          <button type="submit" disabled={!title.trim() || !content.trim()}>
            {editingId !== null ? 'Save Changes' : 'Save Note'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="gh-premium-tool gh-notebook">
      <div className="gh-premium-tool-heading">
        <span>PERSONAL STUDY</span>
        <h2>My Notes</h2>
        <p>Your personal notebook for hymn reflections, Bible study and spiritual insights.</p>
      </div>

      <div className="gh-notebook-search">
        <span>⌕</span>
        <input
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search your notes..."
          aria-label="Search notes"
        />
      </div>

      <div className="gh-notebook-filter">
        {['All Notes', 'Hymn Reflection', 'Bible Study', 'Personal Reflection'].map(item => (
          <button
            type="button"
            key={item}
            className={filter === item ? 'active' : ''}
            onClick={() => setFilter(item)}
          >
            {item === 'Hymn Reflection' ? 'Hymns' : item === 'Personal Reflection' ? 'Personal' : item}
          </button>
        ))}
      </div>

      <div className="gh-notebook-list-heading">
        <h3>Your Notebook</h3>
        <small>{notes.length} saved {notes.length === 1 ? 'note' : 'notes'}</small>
      </div>

      {visibleNotes.length === 0 ? (
        <div className="gh-premium-empty">
          <strong>{notes.length === 0 ? 'Your notebook is empty.' : 'No matching notes.'}</strong>
          <p>
            {notes.length === 0
              ? 'Create your first note to keep your reflections and study insights in one place.'
              : 'Try another search or category.'}
          </p>
        </div>
      ) : (
        <div className="gh-notebook-list">
          {visibleNotes.map(note => (
            <button
              type="button"
              className="gh-notebook-card"
              key={note.id}
              onClick={() => {
                setSelectedNoteId(note.id)
                setScreen('detail')
              }}
            >
              <div className="gh-notebook-card-top">
                <div>
                  <h4>{note.title || 'Untitled note'}</h4>
                  <p className="gh-notebook-card-subtitle">
                    {note.subtitle || 'Personal study note'}
                  </p>
                </div>
                <span className="gh-notebook-open-arrow">›</span>
              </div>
              <div className="gh-notebook-card-bottom">
                <span>{note.category || 'Personal Reflection'}</span>
                <small>{note.updatedAt || note.createdAt || ''}</small>
              </div>
            </button>
          ))}
        </div>
      )}

      <button type="button" className="gh-notebook-create" onClick={openNewNote}>
        <span>＋</span> Create New Note
      </button>

      {notice && (
        <div className="gh-notebook-notice" onClick={() => setNotice('')}>
          {notice}
        </div>
      )}
    </div>
  )
}

export default PremiumNotes
