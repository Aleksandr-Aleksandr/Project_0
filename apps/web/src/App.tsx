import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './lib/auth';
import { ChatPage } from './pages/ChatPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';

function WelcomePane() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="max-w-md px-6 text-center">
        <h2 className="mb-2 text-xl font-semibold">Выберите чат</h2>
        <p className="text-sm leading-relaxed text-slate-400">
          Подключите почту в настройках — треды появятся в списке слева, а новые
          сообщения будут приходить в реальном времени.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<WelcomePane />} />
        <Route path="chat/:chatId" element={<ChatPage kind="chat" />} />
        <Route
          path="contact/:contactId"
          element={<ChatPage kind="contact" />}
        />
        <Route path="search" element={<SearchPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
