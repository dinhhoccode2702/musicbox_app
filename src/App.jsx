import { useEffect, useState } from 'react';
import { parseRoute } from './lib/router.js';
import Home from './pages/Home.jsx';
import Guest from './pages/Guest.jsx';
import Player from './pages/Player.jsx';

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (route.page === 'player') return <Player key={`p-${route.code}`} code={route.code} />;
  if (route.page === 'guest') return <Guest key={`g-${route.code}`} code={route.code} />;
  return <Home />;
}
