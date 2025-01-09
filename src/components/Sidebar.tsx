import { Page } from '../types';
import type { User } from '@supabase/supabase-js';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  user: User | null;
  onSignOut: () => void;
}

const navItems: { page: Page; label: string; icon: string }[] = [
  { page: 'dashboard', label: 'Dashboard', icon: '📊' },
  { page: 'metrics', label: 'Health Metrics', icon: '📈' },
  { page: 'appointments', label: 'Appointments', icon: '📅' },
  { page: 'medication', label: 'Medication', icon: '💊' },
  { page: 'symptoms', label: 'Symptoms', icon: '🤒' },
  { page: 'doctors', label: 'Doctors', icon: '🩺' },
  { page: 'insights', label: 'Insights', icon: '🧠' },
];

export function Sidebar({ currentPage, onNavigate, user, onSignOut }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div>
        <div className="sidebar__brand">
          Health<span className="sidebar__brand-accent">Sync</span>
        </div>

        <nav className="sidebar__nav">
          {navItems.map(({ page, label, icon }) => (
            <button
              key={page}
              onClick={() => onNavigate(page)}
              className={`sidebar__nav-item ${currentPage === page ? 'sidebar__nav-item--active' : ''}`}
            >
              <span className="sidebar__nav-icon">{icon}</span>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar__footer">
        {user ? (
          <div>
            <div className="sidebar__user-email" title={user.email}>
              {user.email}
            </div>
            <div className="sidebar__status">
              <span className="sidebar__status-dot sidebar__status-dot--online" />
              <span className="sidebar__status-text sidebar__status-text--online">Cloud synced</span>
            </div>
            <button onClick={onSignOut} className="sidebar__signout">
              Sign out
            </button>
          </div>
        ) : (
          <div className="sidebar__status">
            <span className="sidebar__status-dot sidebar__status-dot--offline" />
            <span className="sidebar__status-text sidebar__status-text--offline">Local mode</span>
          </div>
        )}
      </div>
    </aside>
  );
}
