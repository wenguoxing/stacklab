/* Above-the-fold pitch. The four-cell spec list doubles as SEO-visible feature text. */
export function Hero() {
  return (
    <section className="hero" id="top">
      <div className="wrap">
        <div className="eyebrow">Free · No signup · Nothing uploaded</div>
        <h1>
          Tolerance stack-up, <em>done properly.</em>
        </h1>
        <p className="hero-sub">
          Worst-case, root-sum-square and Monte Carlo tolerance analysis for mechanical assemblies — with
          Cp/Cpk, PPM yield and a printable report. Built for design, quality and manufacturing engineers
          who need a defensible number in minutes, not a spreadsheet nobody can audit.
        </p>
        <div className="hero-actions">
          <a className="btn btn-primary" href="#calculator">
            Open the calculator
          </a>
          <a className="btn btn-ghost" href="#method">
            How the math works
          </a>
        </div>
        <p className="hero-note">
          <strong>Privacy:</strong> everything runs in your browser. No account, no cookies, no third-party analytics —
          your dimensions never leave this page.
        </p>
        <div className="speclist">
          <div>
            <span className="speclist-k">Methods</span>
            <span className="speclist-v">Worst case · RSS · Monte Carlo</span>
          </div>
          <div>
            <span className="speclist-k">Outputs</span>
            <span className="speclist-v">Cp / Cpk · PPM · P5–P95 · histogram</span>
          </div>
          <div>
            <span className="speclist-k">Distributions</span>
            <span className="speclist-v">Normal · Uniform · Triangular</span>
          </div>
          <div>
            <span className="speclist-k">Reports</span>
            <span className="speclist-v">Print-to-PDF · Clean reports with Pro</span>
          </div>
        </div>
      </div>
    </section>
  );
}