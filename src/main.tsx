import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// After a deploy, a tab opened on the old version asks for script files that no
// longer exist. Vite reports that as `vite:preloadError`; reload once to pick up
// the new version (the flag stops a reload loop if something else is wrong).
window.addEventListener('vite:preloadError', (event) => {
  const key = 'cadence:reloadedForNewVersion';
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  event.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => {
  setTimeout(() => sessionStorage.removeItem('cadence:reloadedForNewVersion'), 10000);
});

createRoot(document.getElementById('root')!).render(<App />);
