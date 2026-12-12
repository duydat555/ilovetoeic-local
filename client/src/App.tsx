import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AdminFeatureStatusProvider } from './context/AdminFeatureStatusContext';
import { FeatureFlagsProvider } from './hooks/useFeatureFlags';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { AppLayout } from './components/layout/AppLayout';
import { RoleGuard } from './components/auth/RoleGuard';
import { AdminFeatureRoute } from './components/auth/AdminFeatureRoute';
import { FeatureRouteGuard } from './components/auth/FeatureRouteGuard';
import { AuthLayout } from './components/auth/AuthLayout';
import { LoginPage } from './pages/Auth/LoginPage';
import { RegisterPage } from './pages/Auth/RegisterPage';
import { PendingApprovalPage } from './pages/Auth/PendingApprovalPage';
import { FrozenAccountPage } from './pages/Auth/FrozenAccountPage';

const LandingPage = lazy(() => import('./pages/Landing/LandingPage').then((m) => ({ default: m.LandingPage })));
const AuthCallbackPage = lazy(() => import('./pages/Auth/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })));
const DashboardLivePage = lazy(() => import('./pages/Dashboard/DashboardLivePage').then((m) => ({ default: m.DashboardLivePage })));
const PracticeRunnerPage = lazy(() => import('./pages/Practice/PracticeRunnerPage').then((m) => ({ default: m.PracticeRunnerPage })));
const PracticeByLevelPage = lazy(() => import('./pages/Practice/PracticeByLevelPage').then((m) => ({ default: m.PracticeByLevelPage })));
const MockTestPage = lazy(() => import('./pages/MockTest/MockTestPage').then((m) => ({ default: m.MockTestPage })));
const TestExamPage = lazy(() => import('./pages/MockTest/TestExamPage').then((m) => ({ default: m.TestExamPage })));
const TestResultPage = lazy(() => import('./pages/Results/TestResultPage').then((m) => ({ default: m.TestResultPage })));
const TopicListPage = lazy(() => import('./pages/Vocabulary/TopicListPage').then((m) => ({ default: m.TopicListPage })));
const SetDetailPage = lazy(() => import('./pages/Vocabulary/SetDetailPage').then((m) => ({ default: m.SetDetailPage })));
const TopicFlashcardPage = lazy(() => import('./pages/Vocabulary/VocabularyLivePage').then((m) => ({ default: m.TopicFlashcardPage })));
const GrammarLivePage = lazy(() => import('./pages/Grammar/GrammarLivePage').then((m) => ({ default: m.GrammarLivePage })));
const ListeningListPage = lazy(() => import('./pages/Listening/ListeningListPage').then((m) => ({ default: m.ListeningListPage })));
const ListeningPracticePage = lazy(() => import('./pages/Listening/ListeningPracticePage').then((m) => ({ default: m.ListeningPracticePage })));
const RankingPage = lazy(() => import('./pages/Ranking/RankingPolishedPage').then((m) => ({ default: m.RankingPage })));
const FeedbackPage = lazy(() => import('./pages/Feedback/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));
const ProfilePage = lazy(() => import('./pages/Profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/Settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const NotificationsPage = lazy(() => import('./pages/Notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const AccountManagementLivePage = lazy(() => import('./pages/Admin/AccountManagementLivePage').then((m) => ({ default: m.AccountManagementLivePage })));
const AdminClassesPage = lazy(() => import('./pages/Admin/AdminClassesPage').then((m) => ({ default: m.AdminClassesPage })));
const ClassStudentsLivePage = lazy(() => import('./pages/Admin/ClassStudentsLivePage').then((m) => ({ default: m.ClassStudentsLivePage })));
const StudentPracticeDetailPage = lazy(() => import('./pages/Admin/StudentPracticeDetailPage').then((m) => ({ default: m.StudentPracticeDetailPage })));
const AdminFeedbackPage = lazy(() => import('./pages/Admin/AdminFeedbackPage').then((m) => ({ default: m.AdminFeedbackPage })));
const AdminAnnouncementsPage = lazy(() => import('./pages/Admin/AdminAnnouncementsPage').then((m) => ({ default: m.AdminAnnouncementsPage })));
const FeatureManagementPage = lazy(() => import('./pages/Admin/FeatureManagementPage').then((m) => ({ default: m.FeatureManagementPage })));
const InterleavedPreviewPage = lazy(() => import('./pages/InterleavedPreviewPage').then((m) => ({ default: m.InterleavedPreviewPage })));

import { BoneyardSkeleton } from './components/common/BoneyardSkeleton';
const ArenaPage = lazy(() => import('./pages/Arena/ArenaPage'));
const StudioPage = lazy(() => import('./pages/Admin/StudioPage'));
const StudioEditorPage = lazy(() => import('./pages/Admin/StudioEditorPage'));
const FlashcardsPage = lazy(() => import('./pages/Learning/FlashcardsPage'));
const AssistantPage = lazy(() => import('./pages/Assistant/AssistantPage'));
const CoachDemo = import.meta.env.DEV ? lazy(() => import('./components/onboarding/__demo__/CoachDemo')) : null;
const SchedulePage = lazy(() => import('./pages/Schedule/SchedulePage'));

const StudentPracticeRedirect: React.FC = () => {
  const { studentId = '' } = useParams();
  return <Navigate to={`/admin/accounts/${studentId}/practice`} replace />;
};

const RouteFallback = () => (
  <div className="min-h-[55vh] grid place-items-center" role="status" aria-label="Đang tải nội dung">
    <BoneyardSkeleton name="app-route-fallback" height={64} width={260} className="shadow-lg" />
  </div>
);

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
        <FeatureFlagsProvider>
        <AdminFeatureStatusProvider>
        <NotificationProvider>
          <BrowserRouter future={{ v7_startTransition: true }}>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/interleaved-preview" element={<InterleavedPreviewPage />} />
            {import.meta.env.DEV && CoachDemo && <Route path="/__coach-demo" element={<CoachDemo />} />}
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/pending-approval" element={<PendingApprovalPage />} />
            <Route path="/account-frozen" element={<FrozenAccountPage />} />

            {/* Application Dashboard Routes with Common Layout */}
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardLivePage />} />
              <Route element={<FeatureRouteGuard feature="arena" />}><Route path="/arena" element={<ArenaPage />} /></Route>
              {/* The Speaking Hub and the old voice page were folded into the assistant (voice mode). */}
              <Route path="/voice" element={<Navigate to="/assistant" replace />} />
              <Route path="/speaking/*" element={<Navigate to="/assistant" replace />} />
              <Route path="/speaking" element={<Navigate to="/assistant" replace />} />
              {/* The AI practice page was removed; old links and bookmarks go to the assistant. */}
              <Route path="/ai-practice" element={<Navigate to="/assistant" replace />} />
              <Route element={<FeatureRouteGuard feature="ai_voice" />}><Route path="/ai-flashcards" element={<FlashcardsPage />} /></Route>
              <Route element={<FeatureRouteGuard feature="ai_voice" />}><Route path="/assistant" element={<AssistantPage />} /></Route>
              <Route path="/grammar-tutor" element={<Navigate to="/assistant" replace />} />
              <Route element={<FeatureRouteGuard feature="ai_voice" />}><Route path="/schedule" element={<SchedulePage />} /></Route>
              <Route element={<FeatureRouteGuard feature="mock_test" />}>
                <Route path="/practice-by-level" element={<PracticeByLevelPage />} />
                <Route path="/practice/runner/:partId" element={<PracticeRunnerPage />} />
                <Route path="/mock-test" element={<MockTestPage />} />
                <Route path="/mock-test/exam/:testId" element={<TestExamPage />} />
                <Route path="/tests" element={<Navigate to="/mock-test" replace />} />
                <Route path="/history" element={<Navigate to="/mock-test?tab=history" replace />} />
                <Route path="/results" element={<TestResultPage />} />
              </Route>
              <Route element={<FeatureRouteGuard feature="vocabulary" />}>
                <Route path="/vocabulary" element={<TopicListPage />} />
                <Route path="/vocabulary/all" element={<Navigate to="/vocabulary" replace />} />
                <Route path="/vocabulary/set/:setId" element={<SetDetailPage />} />
                <Route path="/vocabulary/:topicId" element={<TopicFlashcardPage />} />
              </Route>
              <Route element={<FeatureRouteGuard feature="grammar" />}><Route path="/grammar" element={<GrammarLivePage />} /></Route>
              <Route element={<FeatureRouteGuard feature="listening" />}>
                <Route path="/listening" element={<ListeningListPage />} />
                <Route path="/listening/:setId" element={<ListeningPracticePage />} />
              </Route>
              <Route path="/mistake-notebook" element={<Navigate to="/dashboard" replace />} />
              <Route element={<FeatureRouteGuard feature="ranking" />}><Route path="/ranking" element={<RankingPage />} /></Route>
              <Route element={<FeatureRouteGuard feature="feedback" />}><Route path="/feedback" element={<FeedbackPage />} /></Route>
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />

              {/* The single teacher account manages students and system features. */}
              <Route element={<RoleGuard allowedRoles={['admin']} />}>
                <Route path="/admin" element={<Navigate to="/admin/accounts" replace />} />
                <Route path="/admin/overview" element={<Navigate to="/admin/accounts" replace />} />
                <Route path="/admin/accounts" element={<AdminFeatureRoute route="/admin/accounts"><AccountManagementLivePage /></AdminFeatureRoute>} />
                <Route path="/admin/accounts/:studentId/practice" element={<AdminFeatureRoute route="/admin/accounts"><StudentPracticeDetailPage /></AdminFeatureRoute>} />
                <Route path="/admin/classes" element={<AdminClassesPage />} />
                <Route path="/admin/classes/:classId" element={<ClassStudentsLivePage />} />
                <Route path="/admin/classes/:classId/students" element={<ClassStudentsLivePage />} />
                <Route path="/admin/students/:studentId" element={<StudentPracticeRedirect />} />
                <Route path="/admin/feedback" element={<AdminFeatureRoute route="/admin/feedback"><AdminFeedbackPage /></AdminFeatureRoute>} />
                <Route path="/admin/announcements" element={<AdminFeatureRoute route="/admin/announcements"><AdminAnnouncementsPage /></AdminFeatureRoute>} />
                <Route path="/admin/features" element={<FeatureManagementPage />} />
                <Route path="/admin/studio" element={<StudioPage />} />
                <Route path="/admin/studio/:projectId" element={<StudioEditorPage />} />
              </Route>
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          </BrowserRouter>
          </NotificationProvider>
        </AdminFeatureStatusProvider>
        </FeatureFlagsProvider>
      </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
};

export default App;
