import { ThemeToggle } from './ThemeToggle';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export function TopBar({ searchQuery, onSearchChange }: TopBarProps) {
  return (
    <div className="topbar">
      <div className="topbar__search">
        <svg
          className="topbar__search-icon"
          width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          placeholder="Search records, appointments, medications..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="topbar__search-input"
          aria-label="Search health records"
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange('')}
            className="topbar__search-clear"
            aria-label="Clear search"
          >
            ✕
          </button>
        )}
      </div>

      <div className="topbar__actions">
        <ThemeToggle />
        <div className="topbar__avatar" />
      </div>
    </div>
  );
}
