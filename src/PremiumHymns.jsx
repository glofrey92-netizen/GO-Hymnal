import { useEffect, useRef, useState } from 'react'
import catalogue from './data/premiumHymns.json'
import HymnDetails from './HymnDetails.jsx'

function PremiumHymns({
  registerBackHandler,
  isFavourite,
  onToggleFavourite
}) {
  const [groupId, setGroupId] = useState(null)
  const [selectedHymn, setSelectedHymn] = useState(null)
  const [search, setSearch] = useState('')
  const navigationRef = useRef(null)

  const groups = catalogue.groups || []
  const activeGroup = groups.find(group => group.id === groupId)

  const allHymns = groups.flatMap(group =>
    (group.hymns || []).map(hymn => ({
      ...hymn,
      collection: 'Premium',
      collectionName: 'Premium Hymns',
      groupId: group.id,
      groupName: group.name
    }))
  )

  const goBack = () => {
    if (selectedHymn) {
      setSelectedHymn(null)
      return true
    }

    if (groupId) {
      setGroupId(null)
      setSearch('')
      return true
    }

    return false
  }

  navigationRef.current = goBack

  useEffect(() => {
    if (!registerBackHandler) return

    registerBackHandler(() => navigationRef.current?.() || false)

    return () => registerBackHandler(null)
  }, [registerBackHandler])

  const openHymn = hymn => {
    setSelectedHymn({
      ...hymn,
      collection: 'Premium',
      collectionName: 'Premium Hymns'
    })
  }

  const visibleHymns = (activeGroup?.hymns || [])
    .map(hymn => ({
      ...hymn,
      collection: 'Premium',
      collectionName: 'Premium Hymns',
      groupId: activeGroup.id,
      groupName: activeGroup.name
    }))
    .filter(hymn => {
      const term = search.trim().toLowerCase()
      if (!term) return true

      return [
        hymn.number,
        hymn.title,
        hymn.author,
        hymn.tune,
        hymn.category,
        hymn.language,
        ...(hymn.verses || [])
      ].join(' ').toLowerCase().includes(term)
    })

  if (selectedHymn) {
    const hymn = selectedHymn
    const saved = isFavourite ? isFavourite(hymn) : false

    return (
      <div className="gh-premium-hymns">
        <HymnDetails
          hymn={hymn}
          onBack={goBack}
          isFavourite={saved}
          onToggleFavourite={() => onToggleFavourite?.(hymn)}
        />

        <section className="gh-ph-metadata">
          <h3>Hymn information</h3>

          <div className="gh-ph-meta-row">
            <span>Hymn number</span>
            <strong>PH {hymn.number}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Collection</span>
            <strong>{hymn.groupName || 'Premium Hymns'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Author</span>
            <strong>{hymn.author || 'Not yet documented'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Year of composition</span>
            <strong>{hymn.year || 'Not yet documented'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Composer / Tune</span>
            <strong>{hymn.tune || hymn.composer || 'Not yet documented'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Category</span>
            <strong>{hymn.category || 'Not yet classified'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Language</span>
            <strong>{hymn.language || 'Not yet documented'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Original source</span>
            <strong>{hymn.source || 'Not yet documented'}</strong>
          </div>

          <div className="gh-ph-meta-row">
            <span>Copyright status</span>
            <strong>{hymn.copyrightStatus || 'Pending verification'}</strong>
          </div>

          <div className="gh-ph-verification">
            <strong>Verification notes</strong>
            <p>{hymn.verificationNotes || 'Copyright and source verification notes have not yet been added.'}</p>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="gh-premium-hymns">
      <div className="gh-premium-tool-heading">
        <span>EXPLORE MORE</span>
        <h2>Premium Hymns</h2>
        <p>
          Discover historic hymns from Africa and the wider Christian
          tradition.
        </p>
      </div>

      {!activeGroup ? (
        <>
          <div className="gh-ph-intro">
            <strong>THE PREMIUM COLLECTION</strong>
            <p>
              Three carefully organised collections, with hymn history,
              authorship and source information.
            </p>
          </div>

          <div className="gh-ph-groups">
            {groups.map(group => (
              <button
                className="gh-ph-group"
                key={group.id}
                onClick={() => setGroupId(group.id)}
              >
                <span className="gh-ph-group-icon">
                  {group.id === 'classic' ? '♫' :
                    group.id === 'african' ? '◈' : '◎'}
                </span>

                <span className="gh-ph-group-copy">
                  <strong>{group.name}</strong>
                  <small>{group.description}</small>
                  <small className="gh-ph-group-count">
                    {(group.hymns || []).length} hymns available
                  </small>
                </span>

                <span className="gh-ph-arrow">›</span>
              </button>
            ))}
          </div>

          <div className="gh-premium-info">
            Premium hymn numbers run continuously from PH 1. Each hymn
            will carry its historical, musical and copyright information.
          </div>
        </>
      ) : (
        <>
          <button
            className="gh-ph-back"
            onClick={goBack}
          >
            ← All Premium collections
          </button>

          <div className="gh-ph-category-heading">
            <span>PREMIUM COLLECTION</span>
            <h3>{activeGroup.name}</h3>
            <p>{activeGroup.description}</p>
          </div>

          <input
            className="gh-ph-search"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search by hymn number, title or author..."
          />

          <div className="gh-ph-results-heading">
            <strong>Hymns</strong>
            <span>{visibleHymns.length} found</span>
          </div>

          {visibleHymns.length > 0 ? (
            <div className="gh-ph-hymn-list">
              {visibleHymns.map(hymn => (
                <button
                  className="gh-ph-hymn-row"
                  key={hymn.number}
                  onClick={() => openHymn(hymn)}
                >
                  <span className="gh-ph-number">
                    PH {hymn.number}
                  </span>

                  <span className="gh-ph-hymn-copy">
                    <strong>{hymn.title}</strong>
                    <small>{hymn.author || 'Author not documented'}</small>
                  </span>

                  <span className="gh-ph-arrow">›</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="gh-ph-empty">
              <span>♫</span>
              <h3>{search ? 'No matching hymns' : 'Collection being prepared'}</h3>
              <p>
                {search
                  ? 'Try another title, hymn number or author.'
                  : 'Verified hymns will appear here as they are added to the catalogue.'}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default PremiumHymns
