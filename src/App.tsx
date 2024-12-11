import { useState } from 'react';
import { Page } from './types';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { EmptyState } from './components/EmptyState';

function App() {
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const pageTitle: Record<Page, string> = {
    dashboard: 'Dashboard',
    metrics: 'Health Metrics',
    appointments: 'Appointments',
    medication: 'Medication',
    symptoms: 'Symptoms',
    doctors: 'Doctors',
    insights: 'Insights',
  };

  return (
    <>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <div className="app-layout">
        <Sidebar
          currentPage={currentPage}
          onNavigate={setCurrentPage}
        />

        <main id="main-content" className="app-main" role="main">
          <TopBar searchQuery={searchQuery} onSearchChange={setSearchQuery} />

          <h1 className="mobile-title">{pageTitle[currentPage]}</h1>

          {/* Mobile Navigation */}
        <div className="mobile-nav">
          {(['dashboard'] as Page[]).map(page => (
            <button
              key={page}
              onClick={() => setCurrentPage(page)}
              className={`mobile-nav__item ${currentPage === page ? 'mobile-nav__item--active' : ''}`}
            >
              {pageTitle[page]}
            </button>
          ))}
        </div>

        {currentPage === 'dashboard' && (
          <EmptyState
            icon="📊"
            title="No health data yet"
            description="Your dashboard will fill in as you record your health."
          />
        )}
        </main>
      </div>
    </>
  );
}

export default App;
