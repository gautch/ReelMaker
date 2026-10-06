import './shell.css';
import { useStore } from '../state/store';
import { Header } from './Header';
import { NoticeBar } from './NoticeBar';
import { RelinkPanel } from './RelinkPanel';
import { RestorePrompt } from './RestorePrompt';
import { TABS } from './tabs';

export function Shell({ center, timeline }: { center: React.ReactNode; timeline: React.ReactNode }) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const Active = (TABS.find((t) => t.id === tab) ?? TABS[0]).Panel;
  return (
    <div className="shell">
      <Header />
      <div className="bars">
        <RestorePrompt />
        <NoticeBar />
      </div>
      <aside className="side">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="panel"><Active /></div>
      </aside>
      <main className="center">{center}</main>
      <section className="timeline">{timeline}</section>
      <RelinkPanel />
    </div>
  );
}
