import '@fontsource/cinzel/500.css';
import '@fontsource/lexend/400.css';
import { createRoot } from 'react-dom/client';
import { initAudio } from './audio/audio';
import { App } from './ui/App';
import './ui/ui.css';

// lets you poke at a running match from the dev console; stripped from the published build
if (import.meta.env.DEV) void import('./devtools');

initAudio();
createRoot(document.getElementById('root')!).render(<App />);
