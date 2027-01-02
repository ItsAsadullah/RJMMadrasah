"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  TEACHER_INACTIVE_REASONS,
  TEACHER_STATUSES,
  getTeacherStatus,
  type TeacherStatus,
} from "@/lib/teacherStatus";
import { supabase } from "@/lib/supabase/client";
import { updateTeacherStatus, type UpdatedTeacherStatus } from "@/lib/updateTeacherStatus";

export type StatusTeacher = {
  id: string;
  name: string;
  status?: string | null;
  inactive_reason?: string | null;
};

// Split a stored reason back into dropdown choice + free-text detail,
// e.g. "অন্যান্য: বিদেশে চলে গেছেন" -> { reason: "অন্যান্য", detail: "বিদেশে চলে গেছেন" }.
function parseStoredReason(stored?: string | null): { reason: string; detail: string } {
  const value = stored?.trim() ?? "";
  if (!value) return { reason: "", detail: "" };
  for (const option of TEACHER_INACTIVE_REASONS) {
    if (value === option) return { reason: option, detail: "" };
    if (value.startsWith(`${option}:`)) {
      return { reason: option, detail: value.slice(option.length + 1).trim() };
    }
  }
  return { reason: "অন্যান্য", detail: value };
}

// Mount with the selected teacher so every opening starts with fresh form state.
// initialStatus lets the "নিষ্ক্রিয় করুন"/"সক্রিয় করুন" buttons preselect the target.
export default function TeacherStatusDialog({ teacher, initialStatus, onClose, onUpdated }: {
  teacher: StatusTeacher;
  initialStatus?: TeacherStatus;
  onClose: () => void;
  onUpdated: (row: UpdatedTeacherStatus) => void;
}) {
  const currentStatus = getTeacherStatus(teacher.status).value;
  const stored = parseStoredReason(teacher.inactive_reason);
  const [status, setStatus] = useState<TeacherStatus>(initialStatus ?? currentStatus);
  const [reason, setReason] = useState(stored.reason);
  const [detail, setDetail] = useState(stored.detail);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  const composedReason = reason === "অন্যান্য" && detail.trim()
    ? `অন্যান্য: ${detail.trim()}`
    : reason;
  const reasonMissing = status === "inactive" && !reason;
  const changed = status !== currentStatus
    || (status === "inactive" && composedReason !== (teacher.inactive_reason?.trim() ?? ""));

  async function save() {
    if (submitting.current || reasonMissing || !changed) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const row = await updateTeacherStatus(
        supabase, teacher.id, status, status === "inactive" ? composedReason : null,
      );
      onUpdated(row);
      onClose();
    } catch (err) {
      // Show the clear Bangla message (e.g. migration not run yet) when we have one.
      const message = err instanceof Error ? err.message : "";
      setError(/[\u0980-\u09FF]/.test(message)
        ? message
        : "অবস্থা সংরক্ষণ করা যায়নি। সংযোগ ও পরিবর্তনের অনুমতি যাচাই করে আবার চেষ্টা করুন।");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting.current) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>শিক্ষক/স্টাফের অবস্থা পরিবর্তন</DialogTitle>
          <DialogDescription>
            {teacher.name} — বর্তমান অবস্থা: {getTeacherStatus(teacher.status).label}
            {currentStatus === "inactive" && teacher.inactive_reason
              ? ` (কারণ: ${teacher.inactive_reason})`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <label htmlFor="teacher-status" className="text-sm font-medium">নতুন অবস্থা</label>
          <select
            id="teacher-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as TeacherStatus)}
            disabled={saving}
            className="w-full rounded-md border bg-white p-2 text-sm"
          >
            {TEACHER_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>

          {status === "inactive" && (
            <>
              <label htmlFor="teacher-inactive-reason" className="text-sm font-medium">
                নিষ্ক্রিয় করার কারণ <span className="text-red-600">*</span>
              </label>
              <select
                id="teacher-inactive-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={saving}
                className="w-full rounded-md border bg-white p-2 text-sm"
              >
                <option value="" disabled>কারণ নির্বাচন করুন</option>
                {TEACHER_INACTIVE_REASONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              {reason === "অন্যান্য" && (
                <Input
                  value={detail}
                  onChange={(event) => setDetail(event.target.value)}
                  disabled={saving}
                  placeholder="বিস্তারিত কারণ লিখুন (ঐচ্ছিক)"
                />
              )}
              {reasonMissing && (
                <p className="text-sm text-red-600">নিষ্ক্রিয় করতে হলে কারণ নির্বাচন করা বাধ্যতামূলক।</p>
              )}
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                নিষ্ক্রিয় করলে তিনি ওয়েবসাইটের শিক্ষক তালিকা ও রুটিনের শিক্ষক নির্বাচনে দেখাবেন না এবং
                পোর্টালে লগইন করতে পারবেন না। পুরোনো তথ্য ও বেতনের হিসাব সংরক্ষিত থাকবে।
                ফিরে এলে আবার সক্রিয় করতে পারবেন।
              </p>
            </>
          )}
          {status === "active" && currentStatus === "inactive" && (
            <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              সক্রিয় করলে তিনি আবার ওয়েবসাইটের শিক্ষক তালিকা, রুটিন ও পোর্টাল লগইনে ফিরে আসবেন।
              নিষ্ক্রিয় করার কারণটি মুছে যাবে।
            </p>
          )}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>বাতিল</Button>
          <Button
            disabled={saving || reasonMissing || !changed}
            onClick={save}
            className={status === "inactive" ? "bg-slate-700 hover:bg-slate-800" : "bg-green-600 hover:bg-green-700"}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {saving ? "সংরক্ষণ হচ্ছে..." : status === "inactive" ? "নিষ্ক্রিয় করুন" : "সক্রিয় করুন"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
