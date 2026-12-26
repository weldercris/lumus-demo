import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/gabarito/400.css';
import '@fontsource/gabarito/500.css';
import '@fontsource/gabarito/600.css';
import '@fontsource/gabarito/700.css';
import '@fontsource/gabarito/800.css';
import './styles.css';
import './components/dashboard.css';
import App from './App.jsx';
import { closeOnOutside } from './lib/modals.js';
import { watchUpdates } from './lib/update.js';

closeOnOutside();
createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
if (import.meta.env.PROD) watchUpdates();
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');
