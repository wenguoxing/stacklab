/* Sticky top navigation. Links jump to in-page anchors; the pill states the privacy promise. */
export function Nav() {
  return (
    <header className="nav">
      <div className="wrap nav-inner">
        <a className="brand" href="#top" aria-label="StackLab — back to top">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 22 22" width="22" height="22" focusable="false">
              <rect x="4" y="4.5" width="14" height="3.2" rx="1" fill="#ffffff" />
              <rect x="7" y="9.4" width="8" height="3.2" rx="1" fill="#9db9f7" />
              <rect x="4" y="14.3" width="14" height="3.2" rx="1" fill="#ffffff" />
            </svg>
          </span>
          StackLab
        </a>
        <nav className="nav-links" aria-label="Page sections">
          <a href="#calculator">Calculator</a>
          <a href="#method">Method</a>
          <a href="#examples">Examples</a>
          <a href="#faq">FAQ</a>
          <a href="#pro" className="nav-pro">Pro</a>
          <span className="pill">
            <span className="pill-dot" aria-hidden="true" />
            Runs locally
          </span>
        </nav>
      </div>
    </header>
  );
}