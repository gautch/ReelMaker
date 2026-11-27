import { Fragment, useEffect } from 'react';
import './help.css';
import { FAQ, HELP_TOPICS } from '../help/content';
import { helpAnchorId, type HelpBlock } from '../help/types';
import { useStore } from '../state/store';
import { HELP_BUTTON_ID, HELP_DRAWER_ID, focusAfterClose, shownHelpTopic } from './helpFocus';

const TOPIC_IDS = HELP_TOPICS.map((t) => t.id);

function Block({ b }: { b: HelpBlock }) {
  switch (b.kind) {
    case 'p': return <p>{b.text}</p>;
    case 'note': return <p className="help-note"><span className="help-note-label">Note</span>{b.text}</p>;
    case 'steps': return <ol>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ol>;
    case 'bullets': return <ul>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ul>;
    case 'table':
      return (
        <table className="help-table">
          <thead><tr>{b.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      );
  }
}

/** The Help drawer: non-modal, from the right edge, one scrolling page of every topic and the FAQ. */
export function HelpDrawer() {
  const open = useStore((s) => s.helpOpen);
  return open ? <HelpPanel /> : null;
}

function HelpPanel() {
  const topic = shownHelpTopic(useStore((s) => s.helpTopic), TOPIC_IDS);
  const seq = useStore((s) => s.helpSeq);
  const openHelp = useStore((s) => s.openHelp);
  const closeHelp = useStore((s) => s.closeHelp);

  // Remember what had focus when Help opened; on close give it back (keyboard closes only, see focusAfterClose).
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      focusAfterClose(useStore.getState().helpReturnFocus, opener, document.body, document.getElementById(HELP_BUTTON_ID))?.focus();
    };
  }, []);

  // Show the asked-for topic: move focus to its heading and scroll it to the top of the drawer.
  useEffect(() => {
    const el = document.getElementById(helpAnchorId(topic));
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'start' });
  }, [topic, seq]);

  return (
    <div id={HELP_DRAWER_ID} className="help-drawer" role="dialog" aria-modal="false" aria-labelledby="help-title">
      <div className="help-head">
        <h2 id="help-title">Help</h2>
        <button className="hbtn" aria-label="Close help" onClick={(e) => closeHelp({ returnFocus: e.detail === 0 })}>Close</button>
      </div>
      <nav className="help-toc" aria-label="Help contents">
        {HELP_TOPICS.map((t) => <button key={t.id} className="chip" onClick={() => openHelp(t.id)}>{t.title}</button>)}
      </nav>
      <div className="help-body">
        {HELP_TOPICS.map((t) => (
          <section key={t.id} className="help-topic" aria-labelledby={helpAnchorId(t.id)}>
            <h3 id={helpAnchorId(t.id)} tabIndex={-1}>{t.title}</h3>
            {t.blocks.map((b, i) => <Block key={i} b={b} />)}
            {t.id === 'faq' && FAQ.map((f) => (
              <Fragment key={f.id}>
                <h4 id={helpAnchorId(`faq-${f.id}`)}>{f.question}</h4>
                {f.answer.map((b, i) => <Block key={i} b={b} />)}
              </Fragment>
            ))}
          </section>
        ))}
        <p><a href="licenses.txt" target="_blank" rel="noreferrer">Credits and licences</a></p>
      </div>
    </div>
  );
}
