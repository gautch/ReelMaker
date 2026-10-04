import { createRoot } from 'react-dom/client';
import './tokens/tokens.css';
import './tokens/fonts';
import { checkBrowserSupport } from './support/browserCheck';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);
const support = checkBrowserSupport(window);
if (support.ok) {
  root.render(<App />);
} else {
  root.render(
    <div style={{ padding: 'var(--space-8)', maxWidth: 640 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', textTransform: 'uppercase' }}>Unsupported browser</h1>
      <p>This tool needs a Chromium-based browser (Chrome or Edge) on Windows. Missing: {support.missing.join(', ')}.</p>
    </div>,
  );
}
