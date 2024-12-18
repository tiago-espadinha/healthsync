import { useState } from 'react';
import { Page } from './types';
import { useHealthRecords } from './hooks/useHealthRecords';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { EmptyState } from './components/EmptyState';
import { MetricsPage } from './pages/MetricsPage';

function App() {
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const {
    records,
    addRecord,
    deleteRecord,
    getWeeklyData,
  } = useHealthRecords();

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
          {(['dashboard', 'metrics'] as Page[]).map(page => (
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

        {currentPage === 'metrics' && (
          <div key="metrics" className="page-transition">
          <MetricsPage
            records={records}
            onAddRecord={addRecord}
            onDeleteRecord={deleteRecord}
            getWeeklyData={getWeeklyData}
            searchQuery={searchQuery}
          />
          </div>
        )}
        </main>
      </div>
    </>
  );
}

export default App;
