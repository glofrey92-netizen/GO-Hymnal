from pathlib import Path
import re
import shutil

wp = Path("src/WorshipPlanner.jsx")
app = Path("src/App.jsx")
css = Path("src/App.css")

for p in (wp, app, css):
    if not p.exists():
        raise SystemExit(f"Missing file: {p}")
    shutil.copy2(p, Path(str(p) + ".before-wp-redesign.bak"))

s = wp.read_text()

state = "  const [draftTitle, setDraftTitle] = useState('')"
if "const [showCreateModal, setShowCreateModal]" not in s:
    if state not in s:
        raise SystemExit("Could not locate draftTitle state.")
    s = s.replace(state, state + "\n  const [showCreateModal, setShowCreateModal] = useState(false)", 1)

start = s.find("  if (!current) {")
end = s.find('\n\n  return (\n    <div className="wp-root">', start)
if start < 0 or end < 0:
    raise SystemExit("Could not safely locate the Worship Planner overview.")

overview = r'''  if (!current) {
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
  }'''

s = s[:start] + overview + s[end:]
wp.write_text(s)

a = app.read_text()
back_button = '''            {premiumSection !== 'Notes' && (
              <button className="gh-premium-back" onClick={goBack}>
                ← {premiumSection === 'Home' ? 'Back to Home' : 'Premium Home'}
              </button>
            )}
'''
if back_button in a:
    a = a.replace(back_button, '', 1)
elif "Premium Home" in a:
    raise SystemExit("Premium Home button found, but its structure differs. App.jsx was not changed.")
app.write_text(a)

new_css = r'''

/* ===== WORSHIP PLANNER OVERVIEW REDESIGN ===== */
.wp-overview-root {
  position: fixed;
  top: 62px;
  bottom: calc(68px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  width: 100%;
  max-width: 600px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 8px 18px 0;
  z-index: 10;
}
.wp-overview-heading {
  flex: 0 0 auto;
  margin: 2px 0 12px;
}
.wp-overview-heading h2 {
  margin: 3px 0;
}
.wp-overview-list-title {
  flex: 0 0 auto;
  margin: 8px 0 12px;
  font-size: 16px;
}
.wp-programmes-scroll {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 2px 3px 90px;
}
.wp-programmes-scroll .wp-empty,
.wp-programmes-scroll .wp-programme-card {
  margin: 8px 0;
}
.wp-overview-root .wp-programme-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 14px;
  padding: 16px;
}
.wp-programme-info {
  display: grid;
  gap: 7px;
  min-width: 0;
}
.wp-programme-info strong {
  font-size: 15px;
  overflow-wrap: anywhere;
}
.wp-programme-info small {
  font-size: 12px;
  color: var(--muted-text, #788397);
}
.wp-overview-root .wp-card-actions {
  display: flex;
  width: 100%;
  gap: 8px;
}
.wp-overview-root .wp-card-actions button {
  flex: 1 1 0;
  min-width: 0;
  padding: 11px 7px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 700;
}
.wp-overview-root .wp-card-actions .wp-open-button {
  background: #17345c;
  color: #fff;
}
.wp-overview-root .wp-card-actions .wp-duplicate-button {
  background: #fff;
  color: #17345c;
  border: 1px solid #cbd5e1;
}
.wp-overview-root .wp-card-actions .wp-delete {
  background: #b4232f;
  color: #fff;
}
.wp-create-fixed-button {
  position: absolute;
  right: 20px;
  bottom: 12px;
  width: 58px;
  height: 58px;
  min-height: 58px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #17345c;
  color: #fff;
  font-size: 34px;
  font-weight: 400;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 20;
  box-shadow: 0 4px 14px #0003;
}
.wp-create-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px;
  box-sizing: border-box;
  background: #07142699;
}
.wp-create-modal {
  width: 100%;
  max-width: 420px;
  box-sizing: border-box;
  padding: 22px;
  border-radius: 16px;
  background: var(--card-bg, #fff);
  color: var(--text-color, #172033);
  border: 1px solid var(--border-color, #e4e8ef);
  box-shadow: 0 16px 45px #0003;
}
.wp-create-modal h3 {
  margin: 0 0 20px;
  font-size: 19px;
}
.wp-create-modal form,
.wp-create-modal label {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.wp-create-modal label {
  font-size: 13px;
  font-weight: 700;
}
.wp-create-modal-actions {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}
.wp-create-modal-actions button {
  flex: 1;
  min-height: 44px;
  border: 0;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 700;
}
.wp-modal-cancel {
  background: #eef1f5;
  color: #26334a;
}
.wp-modal-create {
  background: #17345c;
  color: #fff;
}
.wp-modal-create:disabled {
  opacity: .5;
}
[data-theme="dark"] .wp-overview-root .wp-card-actions .wp-duplicate-button {
  background: #f1f5f9;
  color: #17345c;
  border-color: #cbd5e1;
}
[data-theme="dark"] .wp-modal-cancel {
  background: #34425a;
  color: #f1f5f9;
}
@media(max-height: 600px) {
  .wp-overview-root {
    top: 56px;
    bottom: calc(58px + env(safe-area-inset-bottom));
  }
  .wp-overview-heading {
    margin-bottom: 5px;
  }
  .wp-overview-list-title {
    margin: 4px 0 7px;
  }
  .wp-create-fixed-button {
    width: 50px;
    height: 50px;
    min-height: 50px;
  }
}
'''

c = css.read_text()
if "WORSHIP PLANNER OVERVIEW REDESIGN" not in c:
    css.write_text(c + new_css)

print("Worship Planner redesign patch applied.")
print("Backups created with .before-wp-redesign.bak suffix.")
