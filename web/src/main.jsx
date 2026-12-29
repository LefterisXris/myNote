import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

let theme = 'light';
try {
  theme = JSON.parse(localStorage.getItem('theme')) === 'dark' ? 'dark' : 'light';
} catch {
  // προεπιλογή: light
}
document.documentElement.dataset.theme = theme;

createRoot(document.getElementById('root')).render(<App />);
