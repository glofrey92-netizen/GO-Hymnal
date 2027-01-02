import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { jsPDF } from 'jspdf'
import HymnDetails from './HymnDetails.jsx'
import webBibleBooks from './data/webBibleBooks.json'
import { readUserStorage, writeUserStorage, removeUserStorage } from './userStorage.js'

const STORAGE_KEY = 'go-hymnal-premium-notes'
const DRAFT_KEY = 'go-hymnal-premium-notes-draft'
const bibleBookLoaders = import.meta.glob('./data/webBible/books/*.json')

function loadNotes(userId) {
  try {
    const saved = readUserStorage(userId, STORAGE_KEY, [])
    return Array.isArray(saved) ? saved.map(note => ({
      ...note,
      title: note.title || 'Untitled note',
      subtitle: note.subtitle || '',
      text: note.text || '',
      category: note.category || 'Personal Reflection',
      customCategory: note.customCategory || '',
      references: Array.isArray(note.references) ? note.references : [],
      tags: Array.isArray(note.tags) ? note.tags : [],
      pinned: Boolean(note.pinned),
      noteFavourite: Boolean(note.noteFavourite)
    })) : []
  } catch {
    return []
  }
}

function parseBibleReference(value) {
  if (!value || typeof value !== 'string') return null

  const match = value.trim().replace(/[.]$/, '').match(
    /^(.+?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?$/
  )

  if (!match) return null

  let bookName = match[1].trim().replace(/\s+/g, ' ')
  if (bookName.toLowerCase() === 'psalm') bookName = 'Psalms'
  if (bookName.toLowerCase() === 'song of songs') {
    bookName = 'Song of Solomon'
  }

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
    reference: `${book.name} ${chapter}${startVerse ? `:${startVerse}${endVerse !== startVerse ? `-${endVerse}` : ''}` : ''}`
  }
}

function getHymnText(hymn) {
  const verses = Array.isArray(hymn.verses)
    ? hymn.verses
    : [hymn.verses]
  const choruses = Array.isArray(hymn.choruses)
    ? hymn.choruses
    : [hymn.choruses]

  return [
    hymn.number,
    hymn.collection,
    hymn.collectionName,
    hymn.title,
    ...verses,
    ...choruses,
    hymn.chorus,
    hymn.refrain
  ].filter(Boolean).join(' ').toLowerCase()
}

function referenceLabel(reference) {
  return reference.type === 'hymn'
    ? `${reference.collection || 'Hymn'} ${reference.number} - ${reference.title || ''}`
    : reference.reference
}

function safeFileName(value) {
  return (value || 'GO-Hymnal-Note')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 65) || 'GO-Hymnal-Note'
}

function PremiumNotes({
  hymns = [],
  registerBackHandler,
  isFavourite,
  onToggleFavourite,
  userId
}) {
  const [notes, setNotes] = useState(() => loadNotes(userId))
  const [screen, setScreen] = useState('list')
  const [selectedNoteId, setSelectedNoteId] = useState(null)
  const [editingId, setEditingId] = useState(null)

  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState('Personal Reflection')
  const [customCategory, setCustomCategory] = useState('')
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('go-hymnal-notes-view') || 'grid')
  const [showViewOptions, setShowViewOptions] = useState(false)

  useEffect(() => {
    localStorage.setItem('go-hymnal-notes-view', viewMode)
  }, [viewMode])
  const [tagsInput, setTagsInput] = useState('')
  const [referenceInput, setReferenceInput] = useState('')
  const [attachedReferences, setAttachedReferences] = useState([])

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All Notes')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])

  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeHymn, setActiveHymn] = useState(null)
  const [activeBible, setActiveBible] = useState(null)
  const [bibleData, setBibleData] = useState(null)
  const [bibleLoading, setBibleLoading] = useState(false)
  const [bibleError, setBibleError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [draftSaved, setDraftSaved] = useState(false)

  const navigationRef = useRef(null)
  const selectedNote = notes.find(note => note.id === selectedNoteId) || null

  const saveNotes = updated => {
    setNotes(updated)
    writeUserStorage(userId, STORAGE_KEY, updated)
  }

  // Preserve an unfinished note between app sessions.
  useEffect(() => {
    if (screen !== 'editor') return

    const timer = setTimeout(() => {
      try {
        writeUserStorage(userId, DRAFT_KEY, {
          title, subtitle, content, category, customCategory, tagsInput,
          referenceInput, attachedReferences, editingId
        })
        setDraftSaved(true)
      } catch {
        setDraftSaved(false)
      }
    }, 500)

    return () => clearTimeout(timer)
  }, [
    screen, title, subtitle, content, category, customCategory,
    tagsInput, referenceInput, attachedReferences, editingId
  ])

  const openNewNote = () => {
    setEditingId(null)
    setTitle('')
    setSubtitle('')
    setContent('')
    setCategory('Personal Reflection')
    setCustomCategory('')
    setTagsInput('')
    setReferenceInput('')
    setAttachedReferences([])

    try {
      const draft = readUserStorage(userId, DRAFT_KEY, null)
      if (draft && draft.editingId == null) {
        setTitle(draft.title || '')
        setSubtitle(draft.subtitle || '')
        setContent(draft.content || '')
        setCategory(draft.category || 'Personal Reflection')
        setCustomCategory(draft.customCategory || '')
        setTagsInput(draft.tagsInput || '')
        setReferenceInput(draft.referenceInput || '')
        setAttachedReferences(draft.attachedReferences || [])
      }
    } catch {}

    setScreen('editor')
  }

  const openEditNote = note => {
    setEditingId(note.id)
    setTitle(note.title || '')
    setSubtitle(note.subtitle || '')
    setContent(note.text || '')
    setCategory(note.category || 'Personal Reflection')
    setCustomCategory(note.customCategory || '')
    setTagsInput((note.tags || []).join(', '))
    setReferenceInput(note.reference || '')
    setAttachedReferences(note.references || [])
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
      customCategory: category === 'Others' ? customCategory.trim() : '',
      tags: [...new Set(tagsInput.split(',').map(tag => tag.trim()).filter(Boolean))],
      pinned: existing?.pinned || false,
      noteFavourite: existing?.noteFavourite || false,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    }

    saveNotes(
      editingId !== null
        ? notes.map(note => note.id === editingId ? record : note)
        : [record, ...notes]
    )

    removeUserStorage(userId, DRAFT_KEY)
    setSelectedNoteId(record.id)
    setScreen('detail')
    setNotice('Note saved successfully.')
  }

  const deleteNote = id => {
    if (!window.confirm('Delete this note permanently?')) return

    saveNotes(notes.filter(note => note.id !== id))
    setSelectedNoteId(null)
    setScreen('list')
    setNotice('Note deleted.')
  }

  const updateNoteFlag = (id, field) => {
    saveNotes(notes.map(note =>
      note.id === id
        ? { ...note, [field]: !note[field] }
        : note
    ))
  }

  const addReference = reference => {
    const key = reference.type === 'hymn'
      ? `hymn-${reference.collection}-${reference.number}`
      : `bible-${reference.reference}`

    const exists = attachedReferences.some(item =>
      item.type === 'hymn'
        ? `hymn-${item.collection}-${item.number}` === key
        : `bible-${item.reference}` === key
    )

    if (!exists) {
      setAttachedReferences(previous => [...previous, reference])
    }

    setReferenceInput('')
    setSuggestionsOpen(false)
  }

  const removeReference = index => {
    setAttachedReferences(previous =>
      previous.filter((_, i) => i !== index)
    )
  }

  const query = referenceInput.trim().toLowerCase()

  const isNumberQuery = /^\d+$/.test(query)
  const hymnSuggestions = query.length >= 1
    ? hymns.filter(hymn =>
        isNumberQuery
          ? String(hymn.number) === query
          : getHymnText(hymn).includes(query)
      ).slice(0, 7)
    : []

  const parsedBible = parseBibleReference(referenceInput)

  const matchingBooks = query.length >= 2
    ? webBibleBooks.filter(book =>
        book.name.toLowerCase().includes(query)
      ).slice(0, 5)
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

  const hasSuggestions =
    hymnSuggestions.length > 0 || bibleSuggestions.length > 0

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

  const openReference = reference => {
    if (reference.type === 'hymn') openHymnReference(reference)
    if (reference.type === 'bible') openBibleReference(reference)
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

    if (screen === 'list' && selectionMode) {
      setSelectionMode(false)
      setSelectedIds([])
      return true
    }

    return false
  }

  navigationRef.current = goToPreviousScreen

  useEffect(() => {
    if (!registerBackHandler) return

    registerBackHandler(() => navigationRef.current?.() || false)
    return () => registerBackHandler(null)
  }, [registerBackHandler])

  const customCategories = [...new Set(
    notes
      .filter(note => note.category === 'Others' && note.customCategory?.trim())
      .map(note => note.customCategory.trim())
  )]

  const visibleNotes = notes
    .filter(note => {
      const categoryLabel = note.category === 'Others'
        ? (note.customCategory || 'Others')
        : (note.category || 'Personal Reflection')

      const text = [
        note.title, note.subtitle, note.text, categoryLabel,
        note.reference, ...(note.tags || [])
      ].join(' ').toLowerCase()

      const matchesSearch = !search.trim() ||
        text.includes(search.trim().toLowerCase())

      const matchesFilter = filter === 'All Notes' ||
        categoryLabel === filter ||
        (filter === 'Others' && note.category === 'Others')

      return matchesSearch && matchesFilter
    })
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))

  const toggleSelection = id => {
    setSelectedIds(previous =>
      previous.includes(id)
        ? previous.filter(item => item !== id)
        : [...previous, id]
    )
  }

  const makePDF = selectedNotes => {
    const pdf = new jsPDF({
      orientation: 'p',
      unit: 'mm',
      format: 'a4',
      compress: true
    })

    const pageWidth = pdf.internal.pageSize.getWidth()
    const pageHeight = pdf.internal.pageSize.getHeight()

    let pageNumber = 0

    selectedNotes.forEach(note => {
      // Reuse the JPG page renderer to preserve emoji and text layout.
      const imagePages = makeNoteImagePages(note, 'jpg')

      imagePages.forEach(imageData => {
        if (pageNumber > 0) pdf.addPage()

        const imageWidth = pageWidth - 20
        const imageHeight = imageWidth * (1600 / 1240)
        const scale = Math.min(
          1,
          (pageHeight - 20) / imageHeight
        )

        const finalWidth = imageWidth * scale
        const finalHeight = imageHeight * scale
        const x = (pageWidth - finalWidth) / 2
        const y = (pageHeight - finalHeight) / 2

        pdf.addImage(
          imageData,
          'JPEG',
          x,
          y,
          finalWidth,
          finalHeight,
          undefined,
          'FAST'
        )

        pageNumber++
      })
    })

    return pdf
  }

const exportPDF = async (selectedNotes, share = false) => {
    if (!selectedNotes.length || busy) return

    setBusy(true)
    setNotice('Preparing your PDF...')

    try {
      const pdf = makePDF(selectedNotes)
      const base64 = pdf.output('datauristring').split(',')[1]

      const firstTitle = selectedNotes.length === 1
        ? selectedNotes[0].title
        : `${selectedNotes.length}-Notes`

      const fileName = `${safeFileName(firstTitle)}-${Date.now()}.pdf`

      if (Capacitor.isNativePlatform()) {
        const path = `GO Hymnal/Notes/${fileName}`

        await Filesystem.writeFile({
          path,
          data: base64,
          directory: Directory.Documents,
          recursive: true
        })

        const result = await Filesystem.getUri({
          path,
          directory: Directory.Documents
        })

        if (share) {
          await Share.share({
            title: 'GO Hymnal Notes',
            text: selectedNotes.length === 1
              ? `My note: ${selectedNotes[0].title}`
              : `My collection of ${selectedNotes.length} notes`,
            url: result.uri,
            dialogTitle: 'Share GO Hymnal Notes'
          })
          setNotice('Your PDF has been saved and shared.')
        } else {
          setNotice(`PDF saved in Documents/GO Hymnal/Notes: ${fileName}`)
        }
      } else {
        const blob = pdf.output('blob')
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = fileName
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
        setNotice('Your PDF download has started.')
      }
    } catch (error) {
      console.error('Notes PDF export failed:', error)
      setNotice('PDF export failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }


const makeNoteImagePages = (note, format) => {
    const width = 1240
    const height = 1600
    const margin = 100
    const lineHeight = 42
    const maxLines = 24
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')

    if (!ctx) throw new Error('Canvas is not available')

    ctx.font = '30px Arial'

    const wrap = value => {
      const result = []
      String(value || '').split('\n').forEach(paragraph => {
        if (!paragraph.trim()) {
          result.push('')
          return
        }

        let line = ''
        paragraph.split(/\s+/).forEach(word => {
          const candidate = line ? line + ' ' + word : word
          if (line && ctx.measureText(candidate).width > width - margin * 2) {
            result.push(line)
            line = word
          } else {
            line = candidate
          }
        })
        if (line) result.push(line)
      })
      return result
    }

    const references = (note.references || [])
      .map(referenceLabel)

    const body = [
      note.text || '',
      references.length
        ? '\nREFERENCES\n' + references.join('\n')
        : note.reference && !references.length
          ? '\nREFERENCE\n' + note.reference
          : ''
    ].filter(Boolean).join('\n')

    const lines = wrap(body)
    const pages = []

    for (let start = 0; start < Math.max(lines.length, 1); start += maxLines) {
      const pageLines = lines.slice(start, start + maxLines)

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)

      ctx.fillStyle = '#234687'
      ctx.font = 'bold 27px Arial'
      ctx.fillText('GO HYMNAL  |  MY NOTES', margin, 100)

      ctx.fillStyle = '#182d55'
      ctx.font = 'bold 49px Arial'
      let title = note.title || 'Untitled note'
      while (ctx.measureText(title).width > width - margin * 2 && title.length > 5) {
        title = title.slice(0, -4) + '...'
      }
      ctx.fillText(title, margin, 190)

      let y = 255
      ctx.fillStyle = '#667085'
      ctx.font = '25px Arial'

      if (note.subtitle) {
        ctx.fillText(String(note.subtitle).slice(0, 75), margin, y)
        y += 48
      }

      ctx.fillText('Category: ' + (note.category === 'Others' ? (note.customCategory || 'Others') : (note.category || 'Personal Reflection')), margin, y)
      y += 43
      ctx.fillText('Created: ' + (note.createdAt || 'Not recorded'), margin, y)
      y += 43

      if (note.updatedAt) {
        ctx.fillText('Last edited: ' + note.updatedAt, margin, y)
        y += 43
      }

      if (note.tags?.length) {
        ctx.fillText('Tags: ' + note.tags.join(', '), margin, y)
        y += 43
      }

      y += 30
      ctx.strokeStyle = '#d2dae6'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(margin, y)
      ctx.lineTo(width - margin, y)
      ctx.stroke()

      y += 65
      ctx.fillStyle = '#28313f'
      ctx.font = '30px Arial'

      pageLines.forEach(line => {
        if (line) ctx.fillText(line, margin, y)
        y += lineHeight
      })

      ctx.fillStyle = '#858b96'
      ctx.font = '20px Arial'
      ctx.fillText(
        'GO Hymnal - Personal Notes     Page ' +
        (pages.length + 1) + ' of ' +
        Math.max(1, Math.ceil(lines.length / maxLines)),
        margin,
        height - 65
      )

      pages.push(canvas.toDataURL(
        format === 'jpg' ? 'image/jpeg' : 'image/png',
        format === 'jpg' ? 0.88 : undefined
      ))
    }

    return pages
  }

  const exportImages = async (selectedNotes, format = 'png', share = false) => {
    if (!selectedNotes.length || busy) return

    setBusy(true)
    setNotice('Preparing your ' + format.toUpperCase() + ' images...')

    try {
      const files = []

      for (const note of selectedNotes) {
        const pages = makeNoteImagePages(note, format)
        const baseName = safeFileName(note.title || 'GO-Hymnal-Note')

        pages.forEach((dataUrl, index) => {
          files.push({
            name: baseName + (pages.length > 1 ? '-Page-' + (index + 1) : '') +
              '-' + Date.now() + '-' + files.length +
              (format === 'jpg' ? '.jpg' : '.png'),
            data: dataUrl.split(',')[1]
          })
        })
      }

      if (Capacitor.isNativePlatform()) {
        const uris = []

        for (const file of files) {
          const filePath = 'GO Hymnal/Notes/' + file.name

          await Filesystem.writeFile({
            path: filePath,
            data: file.data,
            directory: Directory.Documents,
            recursive: true
          })

          const result = await Filesystem.getUri({
            path: filePath,
            directory: Directory.Documents
          })

          uris.push(result.uri)
        }

        if (share) {
          await Share.share({
            title: 'GO Hymnal Notes',
            files: uris,
            dialogTitle: 'Share GO Hymnal Notes'
          })
          setNotice('Your note images have been saved and shared.')
        } else {
          setNotice(files.length + ' image(s) saved in Documents/GO Hymnal/Notes.')
        }
      } else {
        files.forEach(file => {
          const link = document.createElement('a')
          link.href = 'data:image/' + (format === 'jpg' ? 'jpeg' : 'png') +
            ';base64,' + file.data
          link.download = file.name
          document.body.appendChild(link)
          link.click()
          link.remove()
        })

        setNotice(files.length + ' image(s) download started.')
      }
    } catch (error) {
      console.error('Notes image export failed:', error)
      setNotice('Image export failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const wordCount = content.trim()
    ? content.trim().split(/\s+/).length
    : 0

  const characterCount = content.length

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
    const chapterVerses =
      bibleData?.chapters?.[String(activeBible.chapter)] || []

    const selectedVerses = chapterVerses.filter(verse =>
      activeBible.startVerse === null ||
      (
        verse.verse >= activeBible.startVerse &&
        verse.verse <= (activeBible.endVerse || activeBible.startVerse)
      )
    )

    return (
      <div className="gh-premium-tool gh-notebook gh-notebook-bible-screen">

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
    const refs = selectedNote.references || []

    return (
      <div className="gh-premium-tool gh-notebook gh-notebook-clipboard">

        <div className="gh-premium-tool-heading">
          <span>{selectedNote.category === 'Others' ? (selectedNote.customCategory || 'Others') : (selectedNote.category || 'PERSONAL REFLECTION')}</span>
          <h2>{selectedNote.title}</h2>
          {selectedNote.subtitle && <p>{selectedNote.subtitle}</p>}
          <small>{selectedNote.updatedAt || selectedNote.createdAt || ''}</small>
        </div>

        <div className="gh-notes-detail-flags">
          <button onClick={() => updateNoteFlag(selectedNote.id, 'pinned')}>
            {selectedNote.pinned ? '📌 Unpin note' : '📌 Pin note'}
          </button>
          <button onClick={() => updateNoteFlag(selectedNote.id, 'noteFavourite')}>
            {selectedNote.noteFavourite ? '★ Remove favourite' : '☆ Favourite note'}
          </button>
        </div>

        {selectedNote.tags?.length > 0 && (
          <div className="gh-notes-tags">
            {selectedNote.tags.map(tag => <span key={tag}>{tag}</span>)}
          </div>
        )}

        <div className="gh-notebook-full-content">
          {selectedNote.text}
        </div>

        {(refs.length > 0 || selectedNote.reference) && (
          <section className="gh-notebook-attached">
            <h3>Attached references</h3>
            {refs.map((reference, index) => (
              <button
                type="button"
                key={`${reference.type}-${index}`}
                onClick={() => openReference(reference)}
              >
                <span>{reference.type === 'hymn' ? '♫' : '▤'}</span>
                {referenceLabel(reference)}
                <span>›</span>
              </button>
            ))}
            {refs.length === 0 && <p>{selectedNote.reference}</p>}
          </section>
        )}

        <div className="gh-notebook-detail-actions">
          <button onClick={() => openEditNote(selectedNote)}>Edit Note</button>
          <button disabled={busy} onClick={() => exportImages([selectedNote], 'jpg', false)}>
            Download JPG
          </button>
          <button disabled={busy} onClick={() => exportImages([selectedNote], 'jpg', true)}>
            Share JPG
          </button>
          <button disabled={busy} onClick={() => exportPDF([selectedNote], false)}>
            {busy ? 'Preparing PDF...' : 'Download PDF'}
          </button>
          <button disabled={busy} onClick={() => exportPDF([selectedNote], true)}>
            Share PDF
          </button>
          <button
            className="gh-notebook-delete"
            onClick={() => deleteNote(selectedNote.id)}
          >
            Delete Note
          </button>
        </div>

        {notice && <div className="gh-notebook-notice">{notice}</div>}
      </div>
    )
  }

  if (screen === 'editor') {
    return (
      <div className="gh-premium-tool gh-notebook gh-notebook-clipboard">

        <div className="gh-premium-tool-heading gh-notebook-editor-heading">
          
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
            <option>Others</option>
          </select>

          {category === 'Others' && (
            <>
              <label htmlFor="premium-note-custom-category">Custom category name</label>
              <input
                id="premium-note-custom-category"
                value={customCategory}
                onChange={event => setCustomCategory(event.target.value)}
                placeholder="Enter a category for this note..."
                required
              />
            </>
          )}

          <label htmlFor="premium-note-tags">Tags (separate with commas)</label>
          <input
            id="premium-note-tags"
            value={tagsInput}
            onChange={event => setTagsInput(event.target.value)}
            placeholder="Prayer, Grace, Worship..."
          />

          <label htmlFor="premium-note-reference">
            Hymn or Bible reference (optional)
          </label>
          <small className="gh-notebook-reference-help">
            Search and select a hymn or Bible passage. You can add more than one.
          </small>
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
                  <span>{referenceLabel(reference)}</span>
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

          <div className="gh-notes-writing-stats">
            <span>{wordCount} words</span>
            <span>{characterCount} characters</span>
            <span>{draftSaved ? 'Draft saved' : 'Saving draft...'}</span>
          </div>

          <button type="submit" disabled={!title.trim() || !content.trim()}>
            {editingId !== null ? 'Save Changes' : 'Save Note'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="gh-premium-tool gh-notebook">

      <div className="gh-notebook-fixed-controls">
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

      <div className="gh-notebook-filter gh-notebook-folder">
        <label htmlFor="gh-notebook-folder-select">Folder</label>
        <select
          id="gh-notebook-folder-select"
          value={filter}
          onChange={event => setFilter(event.target.value)}
        >
          <option>All Notes</option>
          <option>Personal Reflection</option>
          <option>Hymn Reflection</option>
          <option>Bible Study</option>
          <option>Others</option>
          {customCategories.map(item => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
      </div>

      <div className="gh-notes-toolbar">
        <button
          type="button"
          onClick={() => {
            setSelectionMode(!selectionMode)
            setSelectedIds([])
          }}
        >
          {selectionMode ? 'Cancel selection' : 'Select notes'}
        </button>
      </div>

      {selectionMode && (
        <div className="gh-notes-selection">
          <span>{selectedIds.length} selected</span>
          <button
            type="button"
            onClick={() => setSelectedIds(visibleNotes.map(note => note.id))}
          >
            Select all
          </button>
          <button type="button" onClick={() => setSelectedIds([])}>
            Clear
          </button>
          <button
            type="button"
            disabled={!selectedIds.length || busy}
            onClick={() => exportPDF(
              notes.filter(note => selectedIds.includes(note.id)),
              false
            )}
          >
            Download combined PDF
          </button>
          <button
            type="button"
            disabled={!selectedIds.length || busy}
            onClick={() => exportPDF(
              notes.filter(note => selectedIds.includes(note.id)),
              true
            )}
          >
            Share combined PDF
          </button>

          <button
            type="button"
            disabled={!selectedIds.length || busy}
            onClick={() => exportImages(
              notes.filter(note => selectedIds.includes(note.id)),
              'jpg',
              false
            )}
          >
            Download selected JPGs
          </button>
          <button
            type="button"
            disabled={!selectedIds.length || busy}
            onClick={() => exportImages(
              notes.filter(note => selectedIds.includes(note.id)),
              'jpg',
              true
            )}
          >
            Share selected JPGs
          </button>
        </div>
      )}

      <div className="gh-notebook-list-heading gh-notebook-view-only">
        <div className="gh-notebook-view-control">
          <button
            type="button"
            className="gh-notebook-view-current"
            aria-label="Change notes view"
            aria-expanded={showViewOptions}
            onClick={() => setShowViewOptions(value => !value)}
          >
            {viewMode === 'grid' ? '▦' : viewMode === 'list' ? '☷' : '▤'}
          </button>
          {showViewOptions && (
            <div className="gh-notebook-view-menu">
              {[
                { id: 'grid', label: 'Grid view', icon: '▦' },
                { id: 'list', label: 'List view', icon: '☷' },
                { id: 'card', label: 'Card view', icon: '▤' }
              ].map(option => (
                <button
                  type="button"
                  key={option.id}
                  className={viewMode === option.id ? 'active' : ''}
                  onClick={() => {
                    setViewMode(option.id)
                    setShowViewOptions(false)
                  }}
                >
                  <span>{option.icon}</span>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      </div>

      <div className="gh-notebook-scroll">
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
        <div className={`gh-notebook-items gh-notebook-view-${viewMode}`}>
          {visibleNotes.map(note => (
            <div className="gh-notes-card-wrap" key={note.id}>
              {selectionMode && (
                <input
                  className="gh-notes-select-checkbox"
                  type="checkbox"
                  checked={selectedIds.includes(note.id)}
                  onChange={() => toggleSelection(note.id)}
                  aria-label={`Select ${note.title}`}
                />
              )}

              <button
                type="button"
                className="gh-notebook-card"
                onClick={() => {
                  if (selectionMode) {
                    toggleSelection(note.id)
                  } else {
                    setSelectedNoteId(note.id)
                    setScreen('detail')
                  }
                }}
              >
                <div className="gh-notebook-card-top">
                  <div>
                    <h4>{note.title || 'Untitled note'}</h4>
                    <p className="gh-notebook-card-subtitle">
                      {note.subtitle || 'Personal study note'}
                    </p>
                  </div>
                  <span className="gh-notebook-open-arrow">
                    {note.pinned ? '📌' : note.noteFavourite ? '★' : '›'}
                  </span>
                </div>

                <p className="gh-notebook-card-preview">
                  {(note.text || '').trim().slice(0, viewMode === 'list' ? 90 : 180)}
                  {(note.text || '').trim().length > (viewMode === 'list' ? 90 : 180) ? '…' : ''}
                </p>

                {note.tags?.length > 0 && (
                  <div className="gh-notes-tags">
                    {note.tags.slice(0, 3).map(tag => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                )}

                <div className="gh-notebook-card-bottom">
                  <span>{note.category === 'Others' ? (note.customCategory || 'Others') : (note.category || 'Personal Reflection')}</span>
                  <small>{note.updatedAt || note.createdAt || ''}</small>
                </div>
              </button>
            </div>
          ))}
        </div>
      )}
      </div>

      <button
        type="button"
        className="gh-notebook-create"
        aria-label="Create New Note"
        title="Create New Note"
        onClick={openNewNote}
      >
        <span>＋</span>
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
