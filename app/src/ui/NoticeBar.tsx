import { useStore } from '../state/store';

const LABELS = { success: 'Done', error: 'Error', warning: 'Notice' } as const;

export function NoticeBar() {
  const notice = useStore((s) => s.notice);
  const kind = useStore((s) => s.noticeKind);
  const setNotice = useStore((s) => s.setNotice);
  if (!notice) return null;
  return (
    <div className={`notice ${kind}`} role={kind === 'success' ? 'status' : 'alert'}>
      <span className="label">{LABELS[kind]}</span>
      <span>{notice}</span>
      <button className="btn ghost" onClick={() => setNotice(null)}>Dismiss</button>
    </div>
  );
}
