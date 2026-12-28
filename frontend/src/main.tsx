import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AirCursor from './components/AirCursor';
import AppShell from './components/AppShell';
import { useDrawing } from './features/drawing/store';
import { handleShortcut } from './features/gestures/shortcuts';
import './index.css';
import Gestures from './pages/Gestures';
import Landing from './pages/Landing';
import Projects from './pages/Projects';
import SettingsPage from './pages/SettingsPage';
import Studio from './pages/Studio';
import { useSettings } from './stores/settings';

// Loaded on demand: they pull in Three.js and the PDF renderer.
const Studio3D = lazy(() => import('./pages/Studio3D'));
const Present = lazy(() => import('./pages/Present'));

function App() {
  useEffect(() => {
    void useSettings.getState().load();
    const warn = (e: BeforeUnloadEvent) => useDrawing.getState().dirty && e.preventDefault();
    window.addEventListener('keydown', handleShortcut);
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  return (
    <BrowserRouter>
      <Suspense fallback={<p className="p-8 text-soft">Loading…</p>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route element={<AppShell />}>
            <Route path="/studio" element={<Studio />} />
            <Route path="/3d" element={<Studio3D />} />
            <Route path="/present" element={<Present />} />
            <Route path="/gestures" element={<Gestures />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <AirCursor />
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
