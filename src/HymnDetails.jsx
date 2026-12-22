function HymnDetails({ hymn, onBack, isFavourite, onToggleFavourite }) {
  if (!hymn) {
    return (
      <div className="feature-card">
        <h3>Hymn not found</h3>
        <button onClick={onBack}>Go back</button>
      </div>
    )
  }

  return (
    <div className="hymn-details">
      <button className="back-button" onClick={onBack}>
        ← Back to collection
      </button>

      <div className="hymn-heading">
        <span>HYMN {hymn.number}</span>
        <h2>{hymn.title}</h2>
      </div>

      <button
        className="favourite-button"
        onClick={onToggleFavourite}
      >
        {isFavourite ? '♥ Remove from Favourites' : '♡ Add to Favourites'}
      </button>

      <div className="hymn-content">
        {hymn.verses?.map((verse, index) => (
          <div className="hymn-verse" key={index}>
            <h3>{index + 1}</h3>
            <p>{verse}</p>
          </div>
        ))}

        {hymn.chorus && (
          <div className="hymn-chorus">
            <h3>Chorus</h3>
            <p>{hymn.chorus}</p>
          </div>
        )}

        {hymn.refrain && (
          <div className="hymn-chorus">
            <h3>Refrain</h3>
            <p>{hymn.refrain}</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default HymnDetails
