import React, { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('React ErrorBoundary:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 20, background: '#3b0707', color: '#fff', minHeight: '100vh', fontFamily: 'monospace', fontSize: 13, whiteSpace: 'pre-wrap' }}>
          <strong>CRASH REACT :</strong>
          {'\n\n'}
          {this.state.error.name}: {this.state.error.message}
          {'\n\n'}
          {this.state.error.stack || ''}
        </div>
      );
    }
    return this.props.children;
  }
}

function showFatal(label: string, err: unknown) {
  const root = document.getElementById('root');
  if (!root) return;
  const msg = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack || ''}` : String(err);
  root.innerHTML = `<div style="padding:20px;background:#3b0707;color:#fff;min-height:100vh;font-family:monospace;font-size:13px;white-space:pre-wrap;"><strong>${label}</strong>\n\n${msg}</div>`;
}

window.addEventListener('error', (e) => {
  showFatal('WINDOW ERROR', e.error || e.message);
});

window.addEventListener('unhandledrejection', (e) => {
  showFatal('UNHANDLED PROMISE', e.reason);
});

(async () => {
  try {
    const { default: App } = await import('./App');
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    createRoot(rootEl).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  } catch (err) {
    showFatal('BOOT IMPORT ERROR', err);
  }
})();
