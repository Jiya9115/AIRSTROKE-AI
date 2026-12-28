import { Box, FolderOpen, Hand, PenTool, Presentation, Settings } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';

const LINKS = [
  ['/studio', PenTool, 'Studio'], ['/3d', Box, '3D'], ['/present', Presentation, 'Present'],
  ['/gestures', Hand, 'Gestures'], ['/projects', FolderOpen, 'Projects'], ['/settings', Settings, 'Settings'],
] as const;

export default function AppShell() {
  return (
    <div className="flex h-full flex-col-reverse sm:flex-row">
      <nav aria-label="Main" className="flex shrink-0 justify-around gap-1 border-line bg-surface p-2 max-sm:border-t sm:w-20 sm:flex-col sm:justify-start sm:border-r">
        <NavLink to="/" className="mb-3 hidden justify-center sm:flex" aria-label="Home">
          <img src="/favicon.svg" alt="" className="h-10 w-10" />
        </NavLink>
        {LINKS.map(([to, Icon, label]) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] transition ${isActive ? 'bg-blue/15 text-white' : 'text-soft hover:bg-raised hover:text-white'}`
            }
          >
            <Icon size={20} />
            {label}
          </NavLink>
        ))}
      </nav>
      <main className="min-h-0 min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
