import { Page } from '../types';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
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

export function Sidebar({ currentPage, onNavigate }: SidebarProps) {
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
        <div className="sidebar__status">
          <span className="sidebar__status-dot sidebar__status-dot--offline" />
          <span className="sidebar__status-text sidebar__status-text--offline">Local mode</span>
        </div>
      </div>
    </aside>
  );
}
