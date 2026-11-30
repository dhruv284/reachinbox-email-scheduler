import { useEffect, useState, useCallback } from "react";
import {
  Mail,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  LogOut,
  Hash,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { API_BASE, apiFetch } from "./api/client";
import type { User, EmailItem } from "./types";
import { ComposeModal } from "./components/ComposeModal";

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"SCHEDULED" | "SENT">("SCHEDULED");
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [slackConnected, setSlackConnected] = useState(false);
  const [slackMeta, setSlackMeta] = useState<{ teamName?: string; channelName?: string }>({});

  const loadUser = useCallback(async () => {
    // Grab token from URL synchronously before calling /api/auth/me
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token");
    if (urlToken) {
      localStorage.setItem("token", urlToken);
      window.history.replaceState({}, "", "/");
    }

    try {
      const res = await apiFetch<{ success: boolean; user: User }>("/api/auth/me");
      setUser(res.user);
      setSlackConnected(Boolean(res.user.slackIntegration?.isActive));
      setSlackMeta({
        teamName: res.user.slackIntegration?.teamName || undefined,
        channelName: res.user.slackIntegration?.channelName || undefined,
      });
    } catch (err) {
      console.error("Auth check failed:", err);
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const loadEmails = useCallback(async () => {
    if (!user) return;
    setListLoading(true);
    try {
      if (searchQuery.trim()) {
        const res = await apiFetch<{ success: boolean; data: EmailItem[] }>(
          `/api/emails/search?q=${encodeURIComponent(searchQuery.trim())}&status=${activeTab}&userId=${user.id}`
        );
        setEmails(res.data);
      } else {
        const res = await apiFetch<{ success: boolean; data: EmailItem[] }>(
          `/api/emails?status=${activeTab}&userId=${user.id}`
        );
        setEmails(res.data);
      }
    } catch (err) {
      console.error("Failed to fetch emails:", err);
    } finally {
      setListLoading(false);
    }
  }, [user, activeTab, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEmails();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadEmails]);

  const handleConnectSlack = async () => {
    if (!user) return;
    const res = await apiFetch<{ success: boolean; url: string }>(
      `/api/slack/connect?userId=${user.id}`
    );
    window.location.href = res.url;
  };

  const handleDisconnectSlack = async () => {
    if (!user) return;
    await apiFetch("/api/slack/disconnect", {
      method: "POST",
      body: JSON.stringify({ userId: user.id }),
    });
    setSlackConnected(false);
    setSlackMeta({});
  };

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    localStorage.removeItem("token");
    setUser(null);
  };

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-slate-600">
        Loading ReachInbox...
      </div>
    );
  }

  // Google Login Screen
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold text-xl">
            R
          </div>
          <h1 className="text-2xl font-bold text-slate-900">ReachInbox Scheduler</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with Google to schedule campaigns, monitor queues, and manage Slack alerts.
          </p>
          <a
            href={`${API_BASE}/api/auth/google`}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50 transition"
          >
            <img
              src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
              alt="Google"
              className="h-5 w-5"
            />
            Continue with Google
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold">
              R
            </div>
            <span className="text-lg font-bold tracking-tight">ReachInbox</span>
          </div>

          <div className="flex items-center gap-4">
            {/* Slack Connect / Disconnect */}
            {slackConnected ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                <Hash className="h-4 w-4 text-emerald-600" />
                <span>
                  Slack: {slackMeta.teamName || "Connected"}
                  {slackMeta.channelName ? ` (${slackMeta.channelName})` : ""}
                </span>
                <button
                  onClick={handleDisconnectSlack}
                  className="ml-1 text-emerald-700 underline hover:text-emerald-950"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={handleConnectSlack}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Hash className="h-4 w-4 text-purple-600" />
                Connect Slack
              </button>
            )}

            {/* User Profile */}
            <div className="flex items-center gap-2.5 border-l border-slate-200 pl-4">
              {user.avatar ? (
                <img src={user.avatar} alt={user.name || "User"} className="h-8 w-8 rounded-full" />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-bold">
                  {(user.name || user.email)[0].toUpperCase()}
                </div>
              )}
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-sm font-medium text-slate-900">{user.name}</div>
                <div className="text-xs text-slate-500">{user.email}</div>
              </div>
              <button
                onClick={handleLogout}
                title="Logout"
                className="ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          {/* Tabs */}
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
            <button
              onClick={() => setActiveTab("SCHEDULED")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "SCHEDULED"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="h-4 w-4" />
              Scheduled Emails
            </button>
            <button
              onClick={() => setActiveTab("SENT")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "SENT"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              Sent Emails
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Elasticsearch Search Bar */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search emails (Elasticsearch)..."
                className="w-64 rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              onClick={loadEmails}
              title="Refresh"
              className="rounded-xl border border-slate-300 bg-white p-2.5 text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              onClick={() => setComposeOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Compose New Email
            </button>
          </div>
        </div>

        {/* Email Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {listLoading ? (
            <div className="p-12 text-center text-sm text-slate-500">Loading emails...</div>
          ) : emails.length === 0 ? (
            <div className="p-12 text-center">
              <Mail className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                No {activeTab.toLowerCase()} emails found
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {searchQuery
                  ? "Try clearing your search query."
                  : 'Click "Compose New Email" to schedule your first outreach batch.'}
              </p>
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Email</th>
                  <th className="px-6 py-3.5">Subject</th>
                  <th className="px-6 py-3.5">
                    {activeTab === "SCHEDULED" ? "Scheduled Time" : "Sent Time"}
                  </th>
                  <th className="px-6 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emails.map((email) => (
                  <tr key={email.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-4 font-medium text-slate-900">{email.toEmail}</td>
                    <td className="px-6 py-4 text-slate-700">{email.subject}</td>
                    <td className="px-6 py-4 text-slate-500">
                      {new Date(
                        activeTab === "SENT" && email.sentAt ? email.sentAt : email.scheduledAt
                      ).toLocaleString()}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          email.status === "SENT"
                            ? "bg-emerald-50 text-emerald-700"
                            : email.status === "FAILED"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {email.status === "FAILED" && <AlertCircle className="h-3 w-3" />}
                        {email.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>

      <ComposeModal
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        senders={user.senders}
        onScheduled={loadEmails}
      />
    </div>
  );
}

export default App;