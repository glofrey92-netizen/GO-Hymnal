import { useEffect, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import webBibleBooks from './data/webBibleBooks.json'
import { readUserStorage, writeUserStorage } from './userStorage.js'

const bibleBookLoaders = import.meta.glob('./data/webBible/books/*.json')

const STORAGE_KEY = 'go-hymnal-service-playlists'

const SECTIONS = [
  {
    id: 'approach',
    title: 'THE APPROACH',
    activities: [
      ['vestry-prayer', 'Vestry Prayer'],
      ['processional', 'Processional Hymn', 'hymn'],
      ['prelude', 'Prelude', 'hymn'],
      ['call-to-worship', 'Call to Worship', 'hymn'],
      ['sentences', 'Sentences'],
      ['adoration-prayers', 'Prayers of Adoration, Confession and Supplication'],
      ['anthem', 'Anthem by the Choir']
    ]
  },
  {
    id: 'word',
    title: 'THE WORD',
    activities: [
      ['first-lesson', 'First Bible Lesson'],
      ['special-rendition', 'Special Rendition'],
      ['second-lesson', 'Second Bible Lesson'],
      ['sermon-hymn', 'Hymn before the Sermon', 'hymn'],
      ['illumination', 'Prayer of Illumination'],
      ['sermon', 'Sermon'],
      ['ascription', 'Ascription of Glory']
    ]
  },
  {
    id: 'response',
    title: 'THE RESPONSE',
    activities: [
      ['creed', "Apostles' Creed"],
      ['thanksgiving-prayers', "Prayers of Thanksgiving, Intercession and the Lord's Prayer"],
      ['communion', 'Hymns for Communion', 'multiple'],
      ['announcement', 'Announcement'],
      ['offerings', 'Offerings — Tithe, Plate and Freewill'],
      ['dedication', 'Dedication of Offerings'],
      ['closing-hymn', 'Closing Hymn', 'hymn'],
      ['benediction', 'Benediction'],
      ['recessional', 'Recessional Hymn', 'hymn'],
      ['vestry-prayers', 'Vestry Prayers']
    ]
  }
]

const ALL_ACTIVITIES = SECTIONS.flatMap(section =>
  section.activities.map(([id, title, type]) => ({
    id, title, type: type || 'activity', section: section.id
  }))
)

const makeSlots = () => Object.fromEntries(
  ALL_ACTIVITIES.map(item => [
    item.id,
    { text: '', hymns: [] }
  ])
)

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const readProgrammes = (userId) => {
  try {
    const saved = readUserStorage(userId, STORAGE_KEY, [])
    if (!Array.isArray(saved)) return []

    return saved.map(programme => ({
      ...programme,
      ministers: Array.isArray(programme.ministers)
        ? programme.ministers
        : programme.minister
          ? [programme.minister]
          : [],
      slots: programme.slots || makeSlots(),
      legacyItems: programme.legacyItems ||
        [...(programme.items || []), ...(programme.hymns || [])]
    }))
  } catch {
    return []
  }
}

function getStanzas(hymn) {
  if (!hymn) return []
  if (Array.isArray(hymn.stanzas) && hymn.stanzas.length) {
    return hymn.stanzas.map(item =>
      typeof item === 'string'
        ? { text: item, chorus: null, refrain: null }
        : item
    )
  }
  return (hymn.verses || []).map((verse, index) => ({
    text: typeof verse === 'string' ? verse : verse?.text || '',
    chorus: hymn.choruses?.[index] ?? hymn.chorus ?? null,
    refrain: hymn.refrains?.[index] ?? hymn.refrain ?? null
  }))
}

export function HymnPresentation({ hymn, onClose, closeLabel = 'Return to Programme' }) {
  const [index, setIndex] = useState(0)
  const stanzas = getStanzas(hymn)
  const stanza = stanzas[index]

  useEffect(() => {
    setIndex(0)
  }, [hymn])

  return (
    <div className="wp-presentation">
      <div className="wp-presentation-top">
        <span>HYMN PRESENTATION</span>
        <button onClick={onClose}>{closeLabel}</button>
      </div>
      <div className="wp-presentation-body">
        <span className="wp-presentation-book">
          {hymn.collection} · HYMN {hymn.number}
        </span>
        <h2>{hymn.title}</h2>
        {stanzas.length ? (
          <>
            <div className="wp-stanza-counter">
              STANZA {index + 1} OF {stanzas.length}
            </div>
            <div className="wp-presented-verse">
              {stanza?.text}
            </div>
            {stanza?.chorus && (
              <div className="wp-presented-chorus">
                <strong>Chorus</strong>
                <p>{stanza.chorus}</p>
              </div>
            )}
            {stanza?.refrain && (
              <div className="wp-presented-chorus">
                <strong>Refrain</strong>
                <p>{stanza.refrain}</p>
              </div>
            )}
          </>
        ) : (
          <p>Lyrics are not available for this hymn.</p>
        )}
      </div>
      <div className="wp-presentation-controls">
        <button disabled={index === 0} onClick={() => setIndex(i => i - 1)}>
          Previous
        </button>
        <button disabled={index >= stanzas.length - 1}
          onClick={() => setIndex(i => i + 1)}>
          Next
        </button>
      </div>
    </div>
  )
}


function parseBibleReference(value) {
  if (!value || typeof value !== 'string') return null

  const clean = value.trim().replace(/[.]$/, '')
  const match = clean.match(
    /^(.+?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?$/
  )
  if (!match) return null

  let bookName = match[1].trim().replace(/\s+/g, ' ')
  const normalized = bookName.toLowerCase()

  if (normalized === 'psalm') bookName = 'Psalms'
  if (normalized === 'song of songs') bookName = 'Song of Solomon'

  const book = webBibleBooks.find(
    item => item.name.toLowerCase() === bookName.toLowerCase()
  )
  if (!book) return null

  const chapter = Number(match[2])
  const startVerse = match[3] ? Number(match[3]) : null
  const endVerse = match[4] ? Number(match[4]) : startVerse

  if (!Number.isInteger(chapter) || chapter < 1 ||
      chapter > book.chapter_count) return null

  if (startVerse !== null && startVerse < 1) return null
  if (endVerse !== null && endVerse < startVerse) return null

  return {
    bookId: book.id,
    bookName: book.name,
    chapter,
    startVerse,
    endVerse
  }
}

function BiblePresentation({ reference, onClose }) {
  const [active, setActive] = useState(reference)
  const [bookData, setBookData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setActive(reference)
  }, [reference])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    setBookData(null)

    const key = `./data/webBible/books/${active.bookId}.json`
    const loader = bibleBookLoaders[key]

    if (!loader) {
      setError('This Bible book is not available offline.')
      setLoading(false)
      return () => { alive = false }
    }

    loader()
      .then(module => {
        if (alive) setBookData(module.default)
      })
      .catch(() => {
        if (alive) setError('Unable to load this Bible book.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => { alive = false }
  }, [active.bookId])

  const verses = bookData?.chapters?.[String(active.chapter)] || []
  const first = active.startVerse || 1
  const last = active.endVerse ||
    (active.startVerse ? active.startVerse : verses.length)

  const displayedVerses = verses.filter(
    verse => verse.verse >= first && verse.verse <= last
  )

  const moveChapter = direction => {
    const bookIndex = webBibleBooks.findIndex(
      book => book.id === active.bookId
    )
    if (bookIndex < 0) return

    let nextBook = webBibleBooks[bookIndex]
    let nextChapter = active.chapter + direction

    if (nextChapter < 1) {
      if (bookIndex === 0) return
      nextBook = webBibleBooks[bookIndex - 1]
      nextChapter = nextBook.chapter_count
    } else if (nextChapter > nextBook.chapter_count) {
      if (bookIndex >= webBibleBooks.length - 1) return
      nextBook = webBibleBooks[bookIndex + 1]
      nextChapter = 1
    }

    setActive({
      bookId: nextBook.id,
      bookName: nextBook.name,
      chapter: nextChapter,
      startVerse: null,
      endVerse: null
    })
  }

  return (
    <div className="wp-bible-presentation">
      <div className="wp-bible-top">
        <div>
          <span>OFFLINE BIBLE READER</span>
          <small>World English Bible · Public Domain</small>
        </div>
        <button type="button" onClick={onClose}>
          Return to Programme
        </button>
      </div>

      <div className="wp-bible-heading">
        <span>HOLY BIBLE · WEB</span>
        <h2>{active.bookName}</h2>
        <h3>Chapter {active.chapter}</h3>
        {active.startVerse && (
          <p>
            Verses {active.startVerse}
            {active.endVerse && active.endVerse !== active.startVerse
              ? `–${active.endVerse}` : ''}
          </p>
        )}
      </div>

      <div className="wp-bible-content">
        {loading ? (
          <p>Loading Bible passage...</p>
        ) : error ? (
          <p>{error}</p>
        ) : displayedVerses.length ? (
          displayedVerses.map(verse => (
            <p className="wp-bible-verse" key={verse.verse}>
              <strong>{verse.verse}</strong>
              {verse.text}
            </p>
          ))
        ) : (
          <p>The requested verses are not available in this chapter.</p>
        )}
      </div>

      <div className="wp-bible-controls">
        <button type="button" onClick={() => moveChapter(-1)}>
          Previous Chapter
        </button>
        <button type="button" onClick={() => moveChapter(1)}>
          Next Chapter
        </button>
      </div>
    </div>
  )
}

export default function WorshipPlanner({ hymns = [], registerBackHandler, userId }) {
  const [programmes, setProgrammes] = useState(() => readProgrammes(userId))
  const [selectedId, setSelectedId] = useState(null)
  const [editing, setEditing] = useState(false)
  const [draftProgramme, setDraftProgramme] = useState(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [hymnSearch, setHymnSearch] = useState('')
  const [presentationHymn, setPresentationHymn] = useState(null)
  const [presentationBible, setPresentationBible] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState('')
  const previewRef = useRef(null)

  useEffect(() => {
    if (!userId) return
    writeUserStorage(userId, STORAGE_KEY, programmes)
  }, [userId, programmes])

  const current = editing
    ? draftProgramme
    : programmes.find(item => item.id === selectedId)

  const updateCurrent = changes => {
    if (!editing) return
    setDraftProgramme(old => old ? { ...old, ...changes } : old)
  }

  const getOrderedActivities = section => {
    const order = current?.activityOrder?.[section.id]
    if (!Array.isArray(order)) return section.activities
    const positions = new Map(order.map((id, index) => [id, index]))
    return [...section.activities].sort((a, b) =>
      (positions.get(a[0]) ?? 9999) - (positions.get(b[0]) ?? 9999)
    )
  }

  const moveActivity = (section, activityId, direction) => {
    const activities = getOrderedActivities(section)
    const index = activities.findIndex(item => item[0] === activityId)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= activities.length) return

    const order = activities.map(item => item[0])
    ;[order[index], order[nextIndex]] = [order[nextIndex], order[index]]

    updateCurrent({
      activityOrder: {
        ...(current.activityOrder || {}),
        [section.id]: order
      }
    })
  }

  const beginEdit = () => {
    const saved = programmes.find(item => item.id === selectedId)
    if (!saved) return

    setDraftProgramme({
      ...saved,
      ministers: [...(saved.ministers || [])],
      slots: Object.fromEntries(
        Object.entries(saved.slots || makeSlots()).map(([key, value]) => [
          key,
          { ...value, hymns: (value.hymns || []).map(hymn => ({ ...hymn })) }
        ])
      ),
      activityOrder: saved.activityOrder
        ? Object.fromEntries(
            Object.entries(saved.activityOrder).map(([key, value]) => [key, [...value]])
          )
        : {}
    })
    setEditing(true)
    setSelectedSlot(null)
    setMessage('')
  }

  const saveDraft = () => {
    if (!draftProgramme) return
    setProgrammes(old => {
      const exists = old.some(item => item.id === draftProgramme.id)
      return exists
        ? old.map(item => item.id === draftProgramme.id ? draftProgramme : item)
        : [draftProgramme, ...old]
    })
    setDraftProgramme(null)
    setEditing(false)
    setSelectedSlot(null)
    setHymnSearch('')
    setMessage('Order saved successfully.')
  }

  const cancelEdit = () => {
    const isNew = !programmes.some(item => item.id === selectedId)
    setDraftProgramme(null)
    setEditing(false)
    setSelectedSlot(null)
    setHymnSearch('')
    if (isNew) setSelectedId(null)
    setMessage('Uncommitted changes discarded.')
  }

  // Let Android Back navigate through the planner before leaving it.
  registerBackHandler?.(() => {
    if (presentationBible) {
      setPresentationBible(null)
      return true
    }

    if (presentationHymn) {
      setPresentationHymn(null)
      return true
    }

    if (selectedSlot) {
      setSelectedSlot(null)
      setHymnSearch('')
      return true
    }

    if (editing) {
      cancelEdit()
      return true
    }

    if (selectedId) {
      setSelectedId(null)
      return true
    }

    // At the planner list: allow the main app to handle Back.
    return false
  })

  const openProgramme = id => {
    setDraftProgramme(null)
    setEditing(false)
    setSelectedSlot(null)
    setSelectedId(id)
    setMessage('')
  }

  const createProgramme = event => {
    event.preventDefault()
    if (!draftTitle.trim()) return
    const programme = {
      id: makeId(),
      title: draftTitle.trim(),
      church: '',
      serviceDate: new Date().toISOString().slice(0, 10),
      serviceTime: '09:00',
      serviceType: 'Sunday Worship',
      venue: '',
      ministers: [],
      notes: '',
      slots: makeSlots(),
      legacyItems: [],
      createdAt: new Date().toLocaleString()
    }
    setDraftTitle('')
    setSelectedId(programme.id)
    setDraftProgramme(programme)
    setEditing(true)
    setSelectedSlot(null)
    setMessage('')
  }

  const deleteProgramme = id => {
    if (!window.confirm('Delete this service programme?')) return
    setProgrammes(old => old.filter(item => item.id !== id))
    if (selectedId === id) {
      setSelectedId(null)
      setDraftProgramme(null)
      setEditing(false)
    }
  }

  const duplicateProgramme = programme => {
    const copy = {
      ...programme,
      id: makeId(),
      title: `${programme.title} (Copy)`,
      createdAt: new Date().toLocaleString(),
      slots: Object.fromEntries(
        Object.entries(programme.slots || makeSlots()).map(([key, value]) => [
          key,
          {
            ...value,
            hymns: (value.hymns || []).map(hymn => ({ ...hymn }))
          }
        ])
      )
    }
    setProgrammes(old => [copy, ...old])
    setMessage('Programme duplicated.')
  }

  const assignHymn = hymn => {
    if (!current || !selectedSlot) return
    const slot = ALL_ACTIVITIES.find(item => item.id === selectedSlot)
    if (!slot) return
    const existing = current.slots?.[selectedSlot] || { text: '', hymns: [] }
    const entry = {
      collection: hymn.collection,
      collectionName: hymn.collectionName,
      number: hymn.number,
      title: hymn.title
    }
    const nextHymns = slot.type === 'multiple'
      ? [...(existing.hymns || []), entry]
      : [entry]

    updateCurrent({
      slots: {
        ...current.slots,
        [selectedSlot]: { ...existing, hymns: nextHymns }
      }
    })
    setHymnSearch('')
    if (slot.type !== 'multiple') setSelectedSlot(null)
  }

  const removeAssignedHymn = (slotId, index) => {
    const slot = current.slots?.[slotId] || { hymns: [] }
    updateCurrent({
      slots: {
        ...current.slots,
        [slotId]: {
          ...slot,
          hymns: slot.hymns.filter((_, i) => i !== index)
        }
      }
    })
  }

  const openAssignedHymn = entry => {
    const hymn = hymns.find(item =>
      item.collection === entry.collection &&
      String(item.number) === String(entry.number)
    )
    if (hymn) setPresentationHymn(hymn)
    else setMessage('The selected hymn could not be found.')
  }

  const filteredHymns = hymnSearch.trim()
    ? hymns.filter(hymn => [
        hymn.number, hymn.title, hymn.collection, hymn.collectionName
      ].join(' ').toLowerCase().includes(hymnSearch.trim().toLowerCase())).slice(0, 20)
    : []

  const addMinister = () => updateCurrent({
    ministers: [...(current.ministers || []), '']
  })

  const updateMinister = (index, value) => updateCurrent({
    ministers: current.ministers.map((name, i) => i === index ? value : name)
  })

  const removeMinister = index => updateCurrent({
    ministers: current.ministers.filter((_, i) => i !== index)
  })

  const saveExportFile = async (base64, extension, mimeType, options = {}) => {
    const safeTitle = (current.title || 'Worship-Programme')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'Worship-Programme'

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const fileName = options.fileName || `${safeTitle}-${timestamp}.${extension}`

    if (Capacitor.isNativePlatform()) {
      const filePath = `GO Hymnal/${fileName}`

      await Filesystem.writeFile({
        path: filePath,
        data: base64,
        directory: Directory.Documents,
        recursive: true
      })

      if (options.share !== false) {
        try {
          const result = await Filesystem.getUri({
            path: filePath,
            directory: Directory.Documents
          })

          await Share.share({
            title: 'GO Hymnal Order of Service',
            text: `Order of Service: ${current.title || 'Worship Programme'}`,
            url: result.uri,
            dialogTitle: 'Share Order of Service'
          })
        } catch (shareError) {
          console.warn('File saved, but sharing was not opened:', shareError)
        }
      }

      return fileName
    }

    const response = await fetch(`data:${mimeType};base64,${base64}`)
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)

    return fileName
  }

  const shareSavedExport = async (fileName, mimeType) => {
    if (!Capacitor.isNativePlatform()) return

    try {
      const result = await Filesystem.getUri({
        path: `GO Hymnal/${fileName}`,
        directory: Directory.Documents
      })

      await Share.share({
        title: 'GO Hymnal Order of Service',
        text: `Order of Service: ${current.title || 'Worship Programme'}`,
        url: result.uri,
        dialogTitle: 'Share Order of Service'
      })
    } catch (error) {
      console.warn('Saved file could not be shared:', error)
    }
  }

  const captureProgrammePages = async () => {
    if (!previewRef.current) {
      throw new Error('Programme preview is unavailable.')
    }

    const exportNode = previewRef.current.cloneNode(true)

    Object.assign(exportNode.style, {
      width: '360px',
      minWidth: '360px',
      maxWidth: '360px',
      boxSizing: 'border-box',
      margin: '0',
      borderRadius: '0',
      boxShadow: 'none',
      background: '#ffffff',
      color: '#222222'
    })

    const wrapper = document.createElement('div')
    Object.assign(wrapper.style, {
      position: 'absolute',
      left: '-10000px',
      top: '0',
      width: '360px',
      background: '#ffffff',
      zIndex: '-1'
    })

    wrapper.appendChild(exportNode)
    document.body.appendChild(wrapper)

    try {
      const canvas = await html2canvas(exportNode, {
        scale: 3,
        width: 360,
        windowWidth: 360,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false
      })

      if (!canvas.width || !canvas.height) {
        throw new Error('Programme image is empty.')
      }

      const pageWidth = 1080
      const pageHeight = 1920

      if (canvas.width !== pageWidth) {
        throw new Error('Could not create the required 1080-pixel export width.')
      }

      const nodeTop = exportNode.getBoundingClientRect().top
      const breakElements = Array.from(
        exportNode.querySelectorAll(
          '.wp-bulletin-row, .wp-bulletin-section h4, .wp-bulletin-footer'
        )
      )

      const breakPositions = breakElements
        .map(element => Math.round(
          (element.getBoundingClientRect().top - nodeTop) * 3
        ))
        .filter(position => position > 0 && position < canvas.height)
        .sort((a, b) => a - b)

      const pages = []
      let offset = 0

      while (offset < canvas.height) {
        const remaining = canvas.height - offset
        let cut = Math.min(offset + pageHeight, canvas.height)

        if (remaining > pageHeight) {
          const candidates = breakPositions.filter(position =>
            position > offset + 900 && position <= offset + pageHeight
          )

          if (candidates.length) {
            cut = candidates[candidates.length - 1]
          }
        }

        if (cut <= offset) {
          cut = Math.min(offset + pageHeight, canvas.height)
        }

        const sliceHeight = cut - offset
        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = pageWidth
        pageCanvas.height = pageHeight

        const context = pageCanvas.getContext('2d')
        if (!context) throw new Error('Could not prepare image page.')

        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, pageWidth, pageHeight)

        context.drawImage(
          canvas,
          0, offset, pageWidth, sliceHeight,
          0, 0, pageWidth, sliceHeight
        )

        pages.push(pageCanvas)
        offset = cut
      }

      return pages
    } finally {
      wrapper.remove()
    }
  }

  const downloadImage = async () => {
    if (!previewRef.current) return
    setExporting(true)
    setMessage('')

    try {
      const pages = await captureProgrammePages()
      const safeTitle = (current.title || 'Worship-Programme')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'Worship-Programme'
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      let firstFileName = ''

      for (let index = 0; index < pages.length; index++) {
        const base64 = pages[index]
          .toDataURL('image/png')
          .split(',')[1]

        if (!base64) throw new Error('Image page could not be generated.')

        const fileName =
          `${safeTitle}-${timestamp}-Page-${String(index + 1).padStart(2, '0')}.png`

        await saveExportFile(base64, 'png', 'image/png', {
          fileName,
          share: false
        })

        if (index === 0) firstFileName = fileName
      }

      if (Capacitor.isNativePlatform() && firstFileName) {
        await shareSavedExport(firstFileName, 'image/png')
      }

      setMessage(
        `${pages.length} screen-sized PNG page(s) saved to Documents/GO Hymnal.`
      )
    } catch (error) {
      console.error(error)
      setMessage('Image export failed. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  const downloadPDF = async () => {
    if (!previewRef.current) return
    setExporting(true)
    setMessage('')

    try {
      const pages = await captureProgrammePages()

      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: [101.25, 180],
        compress: true
      })

      pages.forEach((pageCanvas, index) => {
        if (index > 0) {
          pdf.addPage([101.25, 180], 'p')
        }

        const pageImage = pageCanvas.toDataURL('image/jpeg', 0.92)

        pdf.addImage(
          pageImage,
          'JPEG',
          0,
          0,
          101.25,
          180,
          undefined,
          'FAST'
        )
      })

      const pdfData = pdf.output('datauristring')
      const base64 = pdfData.split(',').pop()

      if (!base64) throw new Error('PDF could not be generated.')

      await saveExportFile(base64, 'pdf', 'application/pdf')

      setMessage(
        `${pages.length}-page phone-friendly PDF saved to Documents/GO Hymnal.`
      )
    } catch (error) {
      console.error(error)
      setMessage('PDF export failed. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  if (presentationBible) {
    return (
      <BiblePresentation
        reference={presentationBible}
        onClose={() => setPresentationBible(null)}
      />
    )
  }

  if (presentationHymn) {
    return (
      <HymnPresentation
        hymn={presentationHymn}
        onClose={() => setPresentationHymn(null)}
      />
    )
  }

  if (!current) {
    return (
      <div className="wp-root wp-overview-root">
        <header className="wp-heading wp-overview-heading">
          <h2>Worship Planner</h2>
        </header>

        <h3 className="wp-list-title wp-overview-list-title">
          My Programmes
        </h3>

        <div className="wp-programmes-scroll">
          {programmes.length === 0 ? (
            <div className="wp-empty">
              No programmes yet. Tap the plus button to create your first programme.
            </div>
          ) : programmes.map(programme => (
            <article className="wp-programme-card" key={programme.id}>
              <div className="wp-programme-info">
                <strong>{programme.title}</strong>
                <small>
                  {programme.serviceDate || 'Date not set'}
                  {programme.serviceTime ? ` · ${programme.serviceTime}` : ''}
                </small>
              </div>
              <div className="wp-card-actions">
                <button className="wp-open-button"
                  onClick={() => openProgramme(programme.id)}>Open</button>
                <button className="wp-duplicate-button"
                  onClick={() => duplicateProgramme(programme)}>Duplicate</button>
                <button className="wp-delete"
                  onClick={() => deleteProgramme(programme.id)}>Delete</button>
              </div>
            </article>
          ))}
          {message && <p className="wp-message">{message}</p>}
        </div>

        {showCreateModal && (
          <div className="wp-create-modal-backdrop"
            onClick={() => {
              setShowCreateModal(false)
              setDraftTitle('')
            }}>
            <div className="wp-create-modal" role="dialog"
              aria-modal="true" aria-labelledby="wp-create-modal-title"
              onClick={event => event.stopPropagation()}>
              <h3 id="wp-create-modal-title">Create Programme</h3>
              <form onSubmit={event => {
                if (!draftTitle.trim()) {
                  event.preventDefault()
                  return
                }
                createProgramme(event)
                setShowCreateModal(false)
              }}>
                <label htmlFor="wp-title">Programme name</label>
                <input id="wp-title" value={draftTitle}
                  onChange={event => setDraftTitle(event.target.value)}
                  placeholder="e.g. Sunday Worship Service" autoFocus />
                <div className="wp-create-modal-actions">
                  <button type="button" className="wp-modal-cancel"
                    onClick={() => {
                      setShowCreateModal(false)
                      setDraftTitle('')
                    }}>Cancel</button>
                  <button type="submit" className="wp-modal-create"
                    disabled={!draftTitle.trim()}>Create Service</button>
                </div>
              </form>
            </div>
          </div>
        )}

        <button className="wp-create-fixed-button" type="button"
          aria-label="Create programme"
          onClick={() => {
            setDraftTitle('')
            setShowCreateModal(true)
          }}>+</button>
      </div>
    )
  }

  return (
    <div className="wp-root">
      <header className="wp-work-heading">
        <span>WORSHIP SERVICE</span>
        <h2>{current.title}</h2>
        <p>Complete the service details and prepare the order of worship.</p>
      </header>

      {editing && <>
      <section className="wp-editor">
        <h3>Service Information</h3>
        <div className="wp-fields">
          <label>Programme title
            <input value={current.title || ''}
              onChange={e => updateCurrent({ title: e.target.value })} />
          </label>
          <label>Church / Congregation
            <input value={current.church || ''}
              onChange={e => updateCurrent({ church: e.target.value })} />
          </label>
          <label>Service date
            <input type="date" value={current.serviceDate || ''}
              onChange={e => updateCurrent({ serviceDate: e.target.value })} />
          </label>
          <label>Service time
            <input type="time" value={current.serviceTime || ''}
              onChange={e => updateCurrent({ serviceTime: e.target.value })} />
          </label>
          <label>Service type
            <select value={current.serviceType || 'Sunday Worship'}
              onChange={e => updateCurrent({ serviceType: e.target.value })}>
              {['Sunday Worship', 'Holy Communion', 'Prayer Meeting',
                'Harvest Thanksgiving', 'Wedding Service', 'Funeral Service',
                'Dedication Service', 'Convention / Conference',
                'Special Service'].map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>Venue
            <input value={current.venue || ''}
              onChange={e => updateCurrent({ venue: e.target.value })} />
          </label>
        </div>

        <div className="wp-ministers">
          <div className="wp-subheading">
            <strong>Officiating Ministers</strong>
            <button onClick={addMinister}>+ Add Minister</button>
          </div>
          {(current.ministers || []).map((minister, index) => (
            <div className="wp-minister-row" key={index}>
              <input value={minister}
                placeholder={`Minister ${index + 1}`}
                onChange={e => updateMinister(index, e.target.value)} />
              <button onClick={() => removeMinister(index)}>Remove</button>
            </div>
          ))}
        </div>
      </section>

      <section className="wp-editor">
        <div className="wp-subheading">
          <h3>Arrange the Order of Service</h3>
          <span>Fixed programme sequence</span>
        </div>

        {SECTIONS.map(section => (
          <div className="wp-edit-section" key={section.id}>
            <h4>{section.title}</h4>
            {getOrderedActivities(section).map(([id, title, type], activityIndex, ordered) => {
              const slot = current.slots?.[id] || { text: '', hymns: [] }
              const hymnSlot = type === 'hymn' || type === 'multiple'
              const isBibleLesson = id === 'first-lesson' || id === 'second-lesson'
              const lessonPassages = isBibleLesson
                ? (Array.isArray(slot.passages) && slot.passages.length
                    ? slot.passages
                    : slot.text?.trim()
                      ? slot.text.split(';').map(value => value.trim()).filter(Boolean)
                      : [''])
                : []
              return (
                <div className="wp-edit-row" key={id}>
                  <div className="wp-activity-order-controls">
                    <button type="button" disabled={activityIndex === 0}
                      onClick={() => moveActivity(section, id, -1)}
                      aria-label={`Move ${title} up`}>↑</button>
                    <button type="button" disabled={activityIndex === ordered.length - 1}
                      onClick={() => moveActivity(section, id, 1)}
                      aria-label={`Move ${title} down`}>↓</button>
                  </div>
                  <div className="wp-edit-title">
                    <strong>{title}</strong>
                    {hymnSlot && (
                      <div className="wp-assigned-hymns">
                        {(slot.hymns || []).map((entry, index) => (
                          <div className="wp-assigned-hymn" key={`${entry.collection}-${entry.number}-${index}`}>
                            <button className="wp-hymn-link"
                              onClick={() => openAssignedHymn(entry)}>
                              {entry.collection} {entry.number}
                            </button>
                            <button className="wp-remove-hymn"
                              onClick={() => removeAssignedHymn(id, index)}
                              aria-label="Remove hymn">×</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="wp-row-controls">
                    {!hymnSlot && isBibleLesson && (
                      <div className="wp-lesson-passages">
                        {lessonPassages.map((passage, passageIndex) => (
                          <div className="wp-lesson-passage" key={passageIndex}>
                            <input
                              value={passage}
                              placeholder={`Bible passage ${passageIndex + 1}, e.g. Genesis 1:2-10`}
                              onChange={e => {
                                const next = [...lessonPassages]
                                next[passageIndex] = e.target.value
                                updateCurrent({
                                  slots: {
                                    ...current.slots,
                                    [id]: {
                                      ...slot,
                                      passages: next,
                                      text: next.filter(value => value.trim()).join('; ')
                                    }
                                  }
                                })
                              }}
                            />
                            <button
                              type="button"
                              className="wp-remove-hymn"
                              aria-label={`Remove passage ${passageIndex + 1}`}
                              onClick={() => {
                                const next = lessonPassages.filter((_, i) => i !== passageIndex)
                                const remaining = next.length ? next : ['']
                                updateCurrent({
                                  slots: {
                                    ...current.slots,
                                    [id]: {
                                      ...slot,
                                      passages: remaining,
                                      text: remaining.filter(value => value.trim()).join('; ')
                                    }
                                  }
                                })
                              }}
                            >×</button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="wp-add-passage"
                          onClick={() => {
                            const next = [...lessonPassages, '']
                            updateCurrent({
                              slots: {
                                ...current.slots,
                                [id]: {
                                  ...slot,
                                  passages: next,
                                  text: next.filter(value => value.trim()).join('; ')
                                }
                              }
                            })
                          }}
                        >+ Add another passage</button>
                      </div>
                    )}
                    {!hymnSlot && !isBibleLesson && (
                      <input value={slot.text || ''}
                        placeholder="Optional details"
                        onChange={e => updateCurrent({
                          slots: {
                            ...current.slots,
                            [id]: { ...slot, text: e.target.value }
                          }
                        })} />
                    )}
                    {hymnSlot && (
                      <button className="wp-assign-button"
                        onClick={() => {
                          setSelectedSlot(id)
                          setHymnSearch('')
                        }}>
                        {type === 'multiple' ? '+ Add Hymn' :
                          slot.hymns?.length ? 'Change Hymn' : '+ Assign Hymn'}
                      </button>
                    )}
                  </div>
                  {selectedSlot === id && (
                    <div className="wp-picker">
                      <input autoFocus value={hymnSearch}
                        placeholder="Search hymn number, title or collection"
                        onChange={e => setHymnSearch(e.target.value)} />
                      <button onClick={() => setSelectedSlot(null)}>Close</button>
                      {filteredHymns.map((hymn, index) => (
                        <button className="wp-picker-result"
                          key={`${hymn.collection}-${hymn.number}-${index}`}
                          onClick={() => assignHymn(hymn)}>
                          <strong>{hymn.collection} {hymn.number}</strong>
                          <span>{hymn.title}</span>
                        </button>
                      ))}
                      {hymnSearch.trim() && filteredHymns.length === 0 &&
                        <p>No matching hymns found.</p>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </section>

      <section className="wp-editor">
        <h3>Worship Team Notes and Instructions</h3>
        <textarea rows="5" value={current.notes || ''}
          placeholder="Instructions for ministers, choir, organist, worship leader and media team..."
          onChange={e => updateCurrent({ notes: e.target.value })} />
      </section>

      </>}
      <section className="wp-preview-section">
        <div className="wp-preview-heading">
          <span>FINISHED PROGRAMME</span>
          <h3>Order of Service Preview</h3>
          <p>{editing
            ? 'Review your changes, then press DONE to save this order.'
            : 'Saved order of service.'}</p>
        </div>

        <div className="wp-bulletin" ref={previewRef}>
          <div className="wp-bulletin-header">
            <div className="wp-bulletin-overline">ORDER OF SERVICE</div>
            <h2>{current.church || 'CHURCH / CONGREGATION'}</h2>
            <h3>{current.title}</h3>
            <p>
              {[current.serviceType, current.serviceDate, current.serviceTime,
                current.venue].filter(Boolean).join('  ·  ')}
            </p>
            {(current.ministers || []).filter(Boolean).length > 0 && (
              <div className="wp-bulletin-ministers">
                <strong>Officiating Ministers</strong>
                <span>{current.ministers.filter(Boolean).join(' · ')}</span>
              </div>
            )}
          </div>

          {SECTIONS.map(section => (
            <div className="wp-bulletin-section" key={section.id}>
              <h4>{section.title}</h4>
              {getOrderedActivities(section).map(([id, title]) => {
                const slot = current.slots?.[id] || { text: '', hymns: [] }
                const entries = slot.hymns || []
                const detail = (slot.text || '').trim()
                const isBibleLesson = id === 'first-lesson' || id === 'second-lesson'
                const displayDetails = isBibleLesson
                  ? (Array.isArray(slot.passages) && slot.passages.length
                      ? slot.passages
                      : detail
                        ? detail.split(';').map(value => value.trim()).filter(Boolean)
                        : [])
                  : detail ? [detail] : []

                return (
                  <div className="wp-bulletin-row" key={id}>
                    <span>{title}</span>

                    {(entries.length > 0 || detail) && (
                      <div className="wp-bulletin-hymns">
                        {entries.map((entry, index) => (
                          <button
                            type="button"
                            className="wp-hymn-link"
                            key={`${entry.collection}-${entry.number}-${index}`}
                            onClick={() => openAssignedHymn(entry)}
                            title="Open hymn presentation"
                          >
                            {entry.collection} {entry.number}
                          </button>
                        ))}

                        {displayDetails.map((passage, passageIndex) => {
                          const bibleReference = parseBibleReference(passage)
                          return bibleReference ? (
                            <button
                              type="button"
                              className="wp-hymn-link wp-bible-reference"
                              key={`${id}-passage-${passageIndex}`}
                              onClick={() => setPresentationBible(bibleReference)}
                              title="Open offline Bible passage"
                            >
                              {passage}
                            </button>
                          ) : (
                            <span
                              className="wp-bulletin-detail"
                              key={`${id}-passage-${passageIndex}`}
                            >{passage}</span>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          <div className="wp-bulletin-footer">
            GO HYMNAL · HYMNS FOR WORSHIP AND DEVOTION
          </div>
        </div>

        <div className="wp-export-actions">
          {editing ? (
            <>
              <button type="button" onClick={saveDraft}>DONE</button>
              <button type="button" onClick={cancelEdit}>Cancel Editing</button>
            </>
          ) : (
            <button type="button" onClick={beginEdit}>EDIT ORDER</button>
          )}
          <button onClick={() => {
            setPresentationHymn(null)
            setMessage('Select a hymn number in the programme to begin its presentation.')
          }}>Hymn Presentation</button>
          <button disabled={exporting} onClick={downloadPDF}>
            {exporting ? 'Preparing...' : 'Download PDF'}
          </button>
          <button disabled={exporting} onClick={downloadImage}>
            {exporting ? 'Preparing...' : 'Download Image'}
          </button>
        </div>
        {message && <p className="wp-message">{message}</p>}
      </section>

      {editing && current.legacyItems?.length > 0 && (
        <details className="wp-legacy">
          <summary>Earlier arrangements preserved ({current.legacyItems.length})</summary>
          <p>These items were saved in an earlier version of the Worship Planner. They have been retained for reference.</p>
          {current.legacyItems.map((item, index) => (
            <div key={item.id || index}>
              {item.collection && item.number
                ? `${item.collection} ${item.number} — ${item.designation || item.title || 'Hymn'}`
                : item.title || item.activityType || 'Earlier service item'}
            </div>
          ))}
        </details>
      )}

      {editing && (
        <div className="wp-bottom-actions">
          <button type="button" onClick={cancelEdit}>Cancel Editing</button>
        </div>
      )}
    </div>
  )
}
