import './shell.css';
import { useStore } from '../state/store';
import { Header } from './Header';
import { HelpDrawer } from './HelpDrawer';
import { NoticeBar } from './NoticeBar';
import { RelinkPanel } from './RelinkPanel';
import { RestorePrompt } from './RestorePrompt';
import { TABS } from './tabs';

export function Shell({ center, timeline }: { center: React.ReactNode; timeline: React.ReactNode }) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const openHelp = useStore((s) => s.openHelp);
  const kind = useStore((s) => s.project.kind);
  const tabs = TABS.filter((t) => (t.id !== 'lyrics' && t.id !== 'textstyle' && t.id !== 'motion') || kind === 'lyrics');
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];
  const Active = active.Panel;
  const helpLabel = `Help for the ${active.label} tab`;
  return (
    <div className="shell">
      <Header />
      <div className="bars">
        <RestorePrompt />
        <NoticeBar />
      </div>
      <aside className="side">
        <div className="tabbar">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </div>
          <button className="tab-help" aria-label={helpLabel} title={helpLabel} onClick={() => openHelp(active.id)}>?</button>
        </div>
        <div className="panel"><Active /></div>
      </aside>
      <main className="center">{center}</main>
      <section className="timeline">{timeline}</section>
      <RelinkPanel />
      <HelpDrawer />
    </div>
  );
}
