import { useEffect, useState } from 'react'

const MIN_FONT_SIZE = 12
const MAX_FONT_SIZE = 28
const DEFAULT_FONT_SIZE = 16

function HymnDetails({ hymn, onBack, isFavourite, onToggleFavourite, backLabel = 'Back to collection' }) {
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(localStorage.getItem('go-hymnal-font-size'))
    return saved >= MIN_FONT_SIZE && saved <= MAX_FONT_SIZE
      ? saved
      : DEFAULT_FONT_SIZE
  })

  useEffect(() => {
    localStorage.setItem('go-hymnal-font-size', String(fontSize))
  }, [fontSize])

  if (!hymn) {
    return (
      <div className="feature-card">
        <h3>Hymn not found</h3>
        <button onClick={onBack}>Go back</button>
      </div>
    )
  }

  const stanzas = hymn.stanzas || hymn.verses?.map((text, index) => ({
    text,
    chorus: hymn.choruses?.[index] ?? hymn.chorus ?? null,
    refrain: hymn.refrains?.[index] ?? hymn.refrain ?? null
  })) || []

  return (
    <div className="hymn-details">
      <button className="back-button" onClick={onBack}>
        ← {backLabel}
      </button>

      <div className="hymn-heading">
        <span>{hymn.collection === 'Premium' ? `PH ${hymn.number}` : `HYMN ${hymn.number}`}</span>
        <div className="hymn-title-row">
          <h2>{hymn.title}</h2>
          <button
            className={`favourite-heart ${isFavourite ? 'saved' : ''}`}
            onClick={onToggleFavourite}
            aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            title={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
          >
            {isFavourite ? '♥' : '♡'}
          </button>
        </div>
      </div>

      <div className="font-controls">
        <span>Text size</span>
        <div>
          <button
            onClick={() => setFontSize(size => Math.max(MIN_FONT_SIZE, size - 1))}
            disabled={fontSize <= MIN_FONT_SIZE}
            aria-label="Decrease font size"
          >
            −
          </button>
          <span>{fontSize}</span>
          <button
            onClick={() => setFontSize(size => Math.min(MAX_FONT_SIZE, size + 1))}
            disabled={fontSize >= MAX_FONT_SIZE}
            aria-label="Increase font size"
          >
            +
          </button>
          <button
            className="font-reset"
            onClick={() => setFontSize(DEFAULT_FONT_SIZE)}
          >
            Reset
          </button>
        </div>
      </div>

      <div className="hymn-content" style={{ '--hymn-font-size': `${fontSize}px` }}>
        {stanzas.length > 0 ? (
          stanzas.map((stanza, index) => {
            const text = typeof stanza === 'string' ? stanza : stanza.text
            const chorus = typeof stanza === 'string' ? null : stanza.chorus
            const refrain = typeof stanza === 'string' ? null : stanza.refrain

            return (
              <div className="hymn-stanza" key={index}>
                <div className="hymn-verse">
                  <h3>{index + 1}</h3>
                  <p>{text}</p>
                </div>

                {chorus && (
                  <div className="hymn-chorus">
                    <h3>Chorus</h3>
                    <p>{chorus}</p>
                  </div>
                )}

                {refrain && (
                  <div className="hymn-chorus">
                    <h3>Refrain</h3>
                    <p>{refrain}</p>
                  </div>
                )}
              </div>
            )
          })
        ) : (
          <div className="feature-card">
            <h3>Lyrics coming soon</h3>
            <p>
              The hymn number and title are available in the catalogue.
              The complete lyrics will be added in a future update.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default HymnDetails
