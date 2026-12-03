import { useEffect, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { WorkspaceNavigation } from '../lib/workspaceNavigation';
import { TopBar } from './TopBar';

export function AppShell() {
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = shell.current;
    if (!viewport || !element) return;
    function resize() {
      if (!viewport || !element) return;
      if (viewport.scale === 1) element.style.setProperty('--workspace-height', `${viewport.height}px`);
      else element.style.removeProperty('--workspace-height');
    }
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);

  return (
    <WorkspaceNavigation>
      <div ref={shell} className="workspace-shell relative flex flex-col overflow-hidden">
        <TopBar />
        <main className="relative z-10 flex min-h-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    </WorkspaceNavigation>
  );
}
