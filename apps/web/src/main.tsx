import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './tema-claro.css';
import './diseno-final.css';
import { aplicarTema } from './ui/tema-color';
import { prepararTimbre } from './ui/timbre';

aplicarTema();
prepararTimbre();

const raiz = document.getElementById('root');
if (!raiz) {
  throw new Error('No está el contenedor de la aplicación.');
}

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Si se publicó una versión nueva mientras la página estaba abierta, las pantallas viejas ya no existen: se recarga sola.
window.addEventListener('vite:preloadError', () => window.location.reload());
