import { useRef, useState } from 'react';
import { track } from '../lib/metrics';
import { SUPPORT_EMAIL, asset } from '../lib/site';
import { isPaddleConfigured, openCheckout } from '../lib/paddle';
import { encodeActivationKey, parseActivationKey, today, type ProLicense } from '../lib/pro';

interface ProPanelProps {
  pro: ProLicense | null;
  onActivated(l: ProLicense): void;
  onDeactivated(): void;
}

interface Status {
  kind: 'error' | 'ok';
  text: string;
}

/**
 * Pro tier: the pitch on the left, the licence panel on the right. Buying opens
 * the Paddle overlay; the `checkout.completed` event is turned into a licence
 * (transaction id) and stored locally. No account, no server.
 */
export function ProPanel({ pro, onActivated, onDeactivated }: ProPanelProps) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const keyText = pro ? encodeActivationKey(pro) : '';
  const paddleReady = isPaddleConfigured();

  const buy = () => {
    setStatus(null);
    track('pro_click');
    openCheckout({
      onCompleted: (l) => {
        track('pro_activated');
        setStatus({ kind: 'ok', text: 'Payment received — Pro is active on this browser.' });
        onActivated(l);
      },
      onClosed: () => setStatus(null),
      onError: (text) => setStatus({ kind: 'error', text }),
    }).catch(() => setStatus({ kind: 'error', text: 'Could not open the Paddle checkout.' }));
    track('pro_checkout');
  };

  const restore = () => {
    try {
      onActivated({ ...parseActivationKey(key), at: today() });
      setKey('');
      setStatus({ kind: 'ok', text: 'Pro restored on this browser.' });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'That activation key is not valid.' });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(keyText);
      setStatus({ kind: 'ok', text: 'Activation key copied — keep it somewhere safe.' });
    } catch {
      const el = keyRef.current;
      if (!el) return;
      el.select();
      const ok = document.execCommand('copy');
      setStatus(
        ok
          ? { kind: 'ok', text: 'Activation key copied — keep it somewhere safe.' }
          : { kind: 'error', text: 'Could not copy automatically — the key is selected, press Ctrl+C.' },
      );
    }
  };

  const deactivate = () => {
    if (!window.confirm('Remove the Pro licence from this browser? Your key stays valid — enter it again to restore Pro.')) return;
    onDeactivated();
    setStatus({ kind: 'ok', text: 'Pro removed from this browser.' });
  };

  return (
    <section className="section" id="pro">
      <div className="wrap">
        <div className="section-head">
          <span className="section-num">Pro</span>
          <h2>Clean, signable reports</h2>
          <p>The calculator is free forever. Pro is for engineers who hand the report to a customer.</p>
        </div>

        <div className="pro-grid">
          <div className="pro-offer">
            <div className="pro-amount">$49</div>
            <div className="pro-price">one-time · per engineer · no subscription</div>
            <h3>StackLab Pro</h3>
            <p>
              One payment, yours to keep. No account to maintain, no seat to reassign, no server that has to be
              online for the tool to work.
            </p>
            <ul className="pro-features">
              <li>No watermark on printed and PDF reports</li>
              <li>Company name and report notes in the header</li>
              <li>Activation key works on every machine you use</li>
              <li>14-day money-back guarantee · <a href={asset('refund-policy/')}>Refund policy</a></li>
              <li>No subscription, no expiry, no data collection</li>
            </ul>
          </div>

          <div className="panel pro-panel">
            <div className="panel-head">
              <span className="panel-title">Your licence</span>
              <span className="spacer" />
              {pro ? <span className="chip chip-good">Pro active</span> : <span className="chip chip-none">Free</span>}
            </div>
            <div className="panel-body">
              {pro ? (
                <>
                  <div className="pro-status">
                    <span>
                      Activated <strong>{pro.at}</strong>
                    </span>
                    <span className="mono">tx {pro.tx}</span>
                  </div>
                  <div className="pro-key-row">
                    <input
                      ref={keyRef}
                      className="pro-key"
                      readOnly
                      value={keyText}
                      aria-label="Activation key"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button type="button" className="btn btn-sm btn-ghost" onClick={copy}>
                      Copy
                    </button>
                  </div>
                  <p className="pro-hint">
                    This is your activation key — keep it. It lives only in this browser; enter it on any other
                    machine to restore Pro. There is no account and no server check.
                  </p>
                  <div className="pro-actions">
                    <button type="button" className="btn btn-sm btn-ghost" onClick={deactivate}>
                      Deactivate on this browser
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="pro-actions">
                    {paddleReady ? (
                      <button type="button" className="btn btn-primary" onClick={buy}>
                        Buy Pro — $49
                      </button>
                    ) : (
                      <a
                        className="btn btn-primary"
                        href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('StackLab Pro purchase')}`}
                        onClick={() => track('pro_click')}
                      >
                        Buy Pro — $49
                      </a>
                    )}
                  </div>
                  <p className="pro-hint">
                    {paddleReady ? (
                      <>
                        Secure checkout by Paddle. When the payment completes your activation key appears here — copy
                        it and keep it.
                      </>
                    ) : (
                      <>
                        Online checkout is being set up. Email {SUPPORT_EMAIL} and we will arrange payment and send
                        your activation key.
                      </>
                    )}
                  </p>
                  <div className="pro-restore">
                    <label htmlFor="pro-key">Already bought? Restore Pro</label>
                    <div className="pro-key-row">
                      <input
                        id="pro-key"
                        className="pro-key"
                        value={key}
                        onChange={(e) => setKey(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') restore();
                        }}
                        placeholder="STACKLAB-PRO-1-…"
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button type="button" className="btn btn-sm btn-ghost" onClick={restore}>
                        Restore
                      </button>
                    </div>
                  </div>
                  {import.meta.env.DEV && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost pro-dev"
                      onClick={() => onActivated({ tx: 'dev-tx', customerId: 'dev', email: 'dev', at: today() })}
                    >
                      Unlock Pro (dev)
                    </button>
                  )}
                </>
              )}
              {status &&
                (status.kind === 'error' ? (
                  <p className="pro-error" role="alert">
                    {status.text}
                  </p>
                ) : (
                  <p className="pro-ok" role="status">
                    {status.text}
                  </p>
                ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}