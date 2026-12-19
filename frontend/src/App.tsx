import { Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import BotsPage from "./pages/BotsPage";
import BotEditor from "./pages/BotEditor";
import CallsPage from "./pages/CallsPage";
import CallDetail from "./pages/CallDetail";
import SettingsPage from "./pages/SettingsPage";
import CampaignsPage from "./pages/CampaignsPage";
import CampaignDetail from "./pages/CampaignDetail";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="bots" element={<BotsPage />} />
        <Route path="bots/new" element={<BotEditor />} />
        <Route path="bots/:id" element={<BotEditor />} />
        <Route path="campaigns" element={<CampaignsPage />} />
        <Route path="campaigns/:id" element={<CampaignDetail />} />
        <Route path="calls" element={<CallsPage />} />
        <Route path="calls/:id" element={<CallDetail />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
