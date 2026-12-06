import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
try { void document.fonts?.load('20px Anton'); } catch { /* ignore */ }

createRoot(document.getElementById('root')!).render(<App />);
