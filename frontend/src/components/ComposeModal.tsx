import React, { useState } from "react";
import { X, Upload, Send, Users } from "lucide-react";
import { apiFetch } from "../api/client";

// Or if you are importing multiple types on the same line:
import { type Sender, type Email } from "../types";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  senders: Sender[];
  onScheduled: () => void;
}

export const ComposeModal: React.FC<Props> = ({ isOpen, onClose, senders, onScheduled }) => {
  const defaultSender = senders[0];
  const [senderId, setSenderId] = useState(defaultSender?.id || "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [rawInput, setRawInput] = useState("");
  const [startTime, setStartTime] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [delaySeconds, setDelaySeconds] = useState<number>(defaultSender?.minDelaySeconds ?? 2);
  const [hourlyLimit, setHourlyLimit] = useState<number>(defaultSender?.hourlyLimit ?? 50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const extractEmails = (text: string): string[] => {
    const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
    return [...new Set(matches.map((e) => e.toLowerCase()))];
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || "");
      const parsed = extractEmails(content);
      setRecipients(parsed);
      setRawInput(parsed.join(", "));
    };
    reader.readAsText(file);
  };

  const handleManualChange = (val: string) => {
    setRawInput(val);
    setRecipients(extractEmails(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (recipients.length === 0) {
      setError("Please upload a CSV/TXT file or enter at least one valid email address.");
      return;
    }

    setLoading(true);
    try {
      await apiFetch("/api/emails/bulk-schedule", {
        method: "POST",
        body: JSON.stringify({
          senderId: senderId || defaultSender?.id,
          recipients,
          subject,
          body,
          scheduledAt: new Date(startTime).toISOString(),
          minDelaySeconds: Number(delaySeconds),
          hourlyLimit: Number(hourlyLimit),
          idempotencyKey: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        }),
      });
      onScheduled();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to schedule emails");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Compose New Email</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6 max-h-[85vh] overflow-y-auto">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From Sender</label>
            <select
              value={senderId || defaultSender?.id || ""}
              onChange={(e) => setSenderId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-600">
                Recipients (Upload CSV/TXT or paste emails)
              </label>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <Users className="h-3.5 w-3.5" />
                {recipients.length} email{recipients.length === 1 ? "" : "s"} detected
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={rawInput}
                onChange={(e) => handleManualChange(e.target.value)}
                placeholder="lead1@company.com, lead2@company.com..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                Upload CSV/TXT
                <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Quick question about your outreach workflow"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Body</label>
            <textarea
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Hi there, ..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
              <input
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Delay Between Emails (sec)
              </label>
              <input
                type="number"
                min={0}
                required
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Hourly Limit (emails/hr)
              </label>
              <input
                type="number"
                min={1}
                required
                value={hourlyLimit}
                onChange={(e) => setHourlyLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {loading ? "Scheduling..." : "Schedule"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};