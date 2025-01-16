import { useState } from 'react';
import { Page } from './types';
import { useHealthRecords } from './hooks/useHealthRecords';
import { useAppointments } from './hooks/useAppointments';
import { useMedications } from './hooks/useMedications';
import { useDoctorContacts } from './hooks/useDoctorContacts';
import { useSymptoms } from './hooks/useSymptoms';
import { useMedicationReminders } from './hooks/useMedicationReminders';
import { useAuth } from './hooks/useAuth';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardPage } from './pages/DashboardPage';
import { MetricsPage } from './pages/MetricsPage';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { MedicationPage } from './pages/MedicationPage';
import { DoctorsPage } from './pages/DoctorsPage';
import { SymptomsPage } from './pages/SymptomsPage';
import { InsightsPage } from './pages/InsightsPage';
import { AuthPage } from './pages/AuthPage';

function AccountApp() {
  const { user, loading, signOut } = useAuth();
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [guestMode, setGuestMode] = useState(false);

  const {
    records,
    addRecord,
    deleteRecord,
    getLatestByType,
    getWeeklyData,
  } = useHealthRecords();

  const {
    appointments,
    addAppointment,
    deleteAppointment,
    updateStatus,
    getUpcoming,
  } = useAppointments();

  const {
    medications,
    addMedication,
    deleteMedication,
    toggleTaken,
    resetDaily,
  } = useMedications();

  const { contacts, addContact, deleteContact } = useDoctorContacts();
  const { symptoms, addSymptom, deleteSymptom } = useSymptoms();
  const { remindersEnabled, toggleReminders } = useMedicationReminders(medications);

  const upcomingAppointments = getUpcoming();

  if (loading) {
    return (
      <div className="app-loading">
        <div className="text-muted">Loading...</div>
      </div>
    );
  }

  if (!user && !guestMode) {
    return <AuthPage onSkip={() => setGuestMode(true)} />;
  }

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
          user={user}
          onSignOut={async () => { await signOut(); setGuestMode(false); }}
        />

        <main id="main-content" className="app-main" role="main">
          <TopBar searchQuery={searchQuery} onSearchChange={setSearchQuery} />

          <h1 className="mobile-title">{pageTitle[currentPage]}</h1>

          {/* Mobile Navigation */}
        <div className="mobile-nav">
          {(['dashboard', 'metrics', 'appointments', 'medication', 'symptoms', 'doctors', 'insights'] as Page[]).map(page => (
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
          <div key="dashboard" className="page-transition">
          <DashboardPage
            records={records}
            appointments={appointments}
            medications={medications}
            getLatestByType={getLatestByType}
            getWeeklyData={getWeeklyData}
            onAddAppointment={addAppointment}
            onDeleteAppointment={deleteAppointment}
            onUpdateAppointmentStatus={updateStatus}
            onToggleMedication={toggleTaken}
            onDeleteMedication={deleteMedication}
            upcomingAppointments={upcomingAppointments}
          />
          </div>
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

        {currentPage === 'appointments' && (
          <div key="appointments" className="page-transition">
          <AppointmentsPage
            appointments={appointments}
            upcomingAppointments={upcomingAppointments}
            onAddAppointment={addAppointment}
            onDeleteAppointment={deleteAppointment}
            onUpdateStatus={updateStatus}
            searchQuery={searchQuery}
          />
          </div>
        )}

        {currentPage === 'medication' && (
          <div key="medication" className="page-transition">
          <MedicationPage
            medications={medications}
            onAddMedication={addMedication}
            onDeleteMedication={deleteMedication}
            onToggleTaken={toggleTaken}
            onResetDaily={resetDaily}
            remindersEnabled={remindersEnabled}
            onToggleReminders={toggleReminders}
          />
          </div>
        )}

        {currentPage === 'symptoms' && (
          <div key="symptoms" className="page-transition">
          <SymptomsPage
            symptoms={symptoms}
            onAddSymptom={addSymptom}
            onDeleteSymptom={deleteSymptom}
          />
          </div>
        )}

        {currentPage === 'doctors' && (
          <div key="doctors" className="page-transition">
          <DoctorsPage
            contacts={contacts}
            onAddContact={addContact}
            onDeleteContact={deleteContact}
          />
          </div>
        )}

        {currentPage === 'insights' && (
          <div key="insights" className="page-transition">
          <InsightsPage
            records={records}
          />
          </div>
        )}
        </main>
      </div>
    </>
  );
}

function App() {
  const { user, loading } = useAuth();
  // Reset forms, async UI feedback and reminder lifetimes at identity boundaries.
  return <AccountApp key={loading ? 'loading' : user ? `account:${user.id}` : 'guest'} />;
}

export default App;
