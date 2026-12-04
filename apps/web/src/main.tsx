import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Landing } from './Landing';
import { Studio, sections } from './Studio';
import type { Section } from './Studio';
import { useLocalEngines } from './Shared';
import { useLiveServices } from './live-services';
import { useStudio } from './store';
import './styles.css';

function App() {
  const [hash, setHash] = useState(location.hash);
  const language = useStudio(state => state.language);
  useLocalEngines();
  useLiveServices(hash.startsWith('#studio'));
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (hash.startsWith('#studio') || !hash) window.scrollTo(0, 0);
    else document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const requested = hash.split('/')[1] as Section;
  return hash.startsWith('#studio') ? <Studio section={sections.includes(requested) ? requested : 'dashboard'} /> : <Landing />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
