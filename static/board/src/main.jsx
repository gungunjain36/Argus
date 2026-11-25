import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter'; // the interface face
import '@fontsource/special-elite/400.css'; // typewriter accents for the case theme: stamps and case numbers
import '@xyflow/react/dist/style.css';
import './styles.css';
import App from './App.jsx';
import { inForge } from './api.js';

/**
 * Atlassian design tokens (colors, type, radii, elevation) in light and dark.
 * Inside Jira, Forge hands us the site's own theme, so Argus follows the user's light/dark setting.
 * In the local preview we load the same tokens from @atlaskit/tokens; ?theme=dark or ?theme=light forces a mode.
 */
async function enableTheme() {
  if (inForge) {
    const { view } = await import('@forge/bridge');
    await view.theme.enable();
    return;
  }
  // setGlobalTheme isn't re-exported from the package root in this version, so import its module directly.
  const { setGlobalTheme } = await import('@atlaskit/tokens/dist/esm/set-global-theme.js');
  const mode = new URLSearchParams(window.location.search).get('theme');
  await setGlobalTheme({
    colorMode: mode === 'dark' || mode === 'light' ? mode : 'auto',
    typography: 'typography',
    shape: 'shape',
    spacing: 'spacing',
  });
}

enableTheme()
  .catch((e) => console.warn("Atlassian theme unavailable, using light fallbacks:", e)) // the CSS carries light fallbacks
  .finally(() => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <App />
      </StrictMode>
    );
  });
