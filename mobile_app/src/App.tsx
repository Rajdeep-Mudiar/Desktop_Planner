import React, { Suspense, useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/layouts/AppShell';
import { useAppStore } from '@/stores/appStore';

const DashboardPage = React.lazy(() => import('@/pages/dashboard/DashboardPage'));
const CalendarPage = React.lazy(() => import('@/pages/calendar/CalendarPage'));
const TasksPage = React.lazy(() => import('@/pages/tasks/TasksPage'));
const GoalsPage = React.lazy(() => import('@/pages/goals/GoalsPage'));
const HabitsPage = React.lazy(() => import('@/pages/habits/HabitsPage'));
const MoodPage = React.lazy(() => import('@/pages/mood/MoodPage'));
const JournalPage = React.lazy(() => import('@/pages/journal/JournalPage'));
const YearInPixelsPage = React.lazy(() => import('@/pages/year-in-pixels/YearInPixelsPage'));
const HealthPage = React.lazy(() => import('@/pages/health/HealthPage'));
const FinancePage = React.lazy(() => import('@/pages/finance/FinancePage'));
const LearningPage = React.lazy(() => import('@/pages/learning/LearningPage'));
const AcademicsPage = React.lazy(() => import('@/pages/academics/AcademicsPage'));
const AttendancePage = React.lazy(() => import('@/pages/attendance/AttendancePage'));
const ProjectsPage = React.lazy(() => import('@/pages/projects/ProjectsPage'));
const NotesPage = React.lazy(() => import('@/pages/notes/NotesPage'));
const FocusPage = React.lazy(() => import('@/pages/focus/FocusPage'));
const AnalyticsPage = React.lazy(() => import('@/pages/analytics/AnalyticsPage'));
const AchievementsPage = React.lazy(() => import('@/pages/achievements/AchievementsPage'));
const AiAssistantPage = React.lazy(() => import('@/pages/ai-assistant/AiAssistantPage'));
const SettingsPage = React.lazy(() => import('@/pages/settings/SettingsPage'));
const CareerHubPage = React.lazy(() => import('@/pages/career/CareerHubPage'));
const LifeHubPage = React.lazy(() => import('@/pages/life/LifeHubPage'));

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="clay-card p-8 max-w-lg mx-auto mt-16 text-center">
          <h2 className="text-[20px] font-extrabold text-ink mb-2">Something went wrong</h2>
          <p className="text-[13px] text-ink-secondary mb-4">{this.state.error.message}</p>
          <button onClick={() => this.setState({ error: null })} className="clay-btn-primary px-5 py-2 text-[13px] font-bold">
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="clay-card px-6 py-4 text-[13.5px] font-bold text-ink-secondary">Loading module...</div>
    </div>
  );
}

export default function App() {
  const loadSettings = useAppStore((s) => s.loadSettings);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  return (
    <HashRouter>
      <AppShell>
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/goals" element={<GoalsPage />} />
              <Route path="/habits" element={<HabitsPage />} />
              <Route path="/mood" element={<MoodPage />} />
              <Route path="/journal" element={<JournalPage />} />
              <Route path="/year-in-pixels" element={<YearInPixelsPage />} />
              <Route path="/health" element={<HealthPage />} />
              <Route path="/finance" element={<FinancePage />} />
              <Route path="/learning" element={<LearningPage />} />
              <Route path="/academics" element={<AcademicsPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/notes" element={<NotesPage />} />
              <Route path="/focus" element={<FocusPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/achievements" element={<AchievementsPage />} />
              <Route path="/ai-assistant" element={<AiAssistantPage />} />
              <Route path="/career" element={<CareerHubPage />} />
              <Route path="/life" element={<LifeHubPage />} />
              <Route path="/settings" element={<SettingsPage initialTab="general" />} />
              <Route path="/data-manager" element={<SettingsPage initialTab="data" />} />
              <Route path="/backup-manager" element={<SettingsPage initialTab="backups" />} />
              <Route path="*" element={<DashboardPage />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </AppShell>
    </HashRouter>
  );
}
