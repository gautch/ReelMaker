import { createRoot } from 'react-dom/client';
import './tokens/tokens.css';
import './tokens/fonts';
import { checkBrowserSupport, exportWarning } from './support/browserCheck';
import { useStore } from './state/store';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);
const support = checkBrowserSupport(window);
if (support.ok) {
  const warning = exportWarning(navigator.userAgent);
  if (warning) useStore.getState().setNotice(warning, 'warning');
  root.render(<App />);
} else {
  root.render(
    <div style={{ padding: 'var(--space-8)', maxWidth: 640 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', textTransform: 'uppercase' }}>Unsupported browser</h1>
      <p>This tool needs Chrome or Edge on a desktop or laptop. Missing: {support.missing.join(', ')}.</p>
    </div>,
  );
}
