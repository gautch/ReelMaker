import { useStore } from '../state/store';

export function NoticeBar() {
  const notice = useStore((s) => s.notice);
  const setNotice = useStore((s) => s.setNotice);
  if (!notice) return null;
  return (
    <div className="notice" role="alert">
      <span>{notice}</span>
      <button className="btn ghost" onClick={() => setNotice(null)}>Dismiss</button>
    </div>
  );
}
