import { startTracking, stopTracking, useTracking } from '../../services/tracking';
import { useSettings } from '../../stores/settings';
import { saveProject } from '../drawing/actions';
import { findObject, useDrawing } from '../drawing/store';

export function comboOf(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): string {
  return `${e.ctrlKey || e.metaKey ? 'ctrl+' : ''}${e.shiftKey ? 'shift+' : ''}${e.key.toLowerCase()}`;
}

/** Global keyboard handling. Drawing shortcuts only act on the Studio screen. */
export function handleShortcut(e: KeyboardEvent): void {
  const target = e.target as HTMLElement;
  if (target.closest('input, textarea, select')) return;
  const combo = comboOf(e);
  const action = Object.entries(useSettings.getState().prefs.shortcuts).find(([, k]) => k === combo)?.[0];
  if (!action) return;
  if (action === 'camera') {
    if (useTracking.getState().status === 'off') void startTracking();
    else stopTracking();
    return;
  }
  if (location.pathname !== '/studio') return;
  e.preventDefault();
  const d = useDrawing.getState();
  if (action === 'undo') d.undo();
  else if (action === 'redo') d.redo();
  else if (action === 'delete') {
    if (findObject(d.doc, d.selectedId)) d.replace(d.selectedId!, null);
  } else if (action === 'pen' || action === 'eraser' || action === 'select' || action === 'text') d.set({ tool: action });
  else if (action === 'grid') d.set({ grid: !d.grid });
  else if (action === 'save') void saveProject();
  else if (action === 'fit') d.set({ fitRequest: d.fitRequest + 1 });
}
