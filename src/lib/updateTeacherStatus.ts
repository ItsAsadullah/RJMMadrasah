import type { SupabaseClient } from "@supabase/supabase-js";
import {
  TEACHER_INACTIVE_REASONS,
  TEACHER_STATUSES,
  type TeacherStatus,
} from "./teacherStatus";

export type UpdatedTeacherStatus = {
  id: string;
  status: string;
  inactive_reason: string | null;
  inactive_at: string | null;
};

export const TEACHER_STATUS_MIGRATION_MESSAGE =
  "শিক্ষক/স্টাফের অবস্থা সংরক্ষণ করা যায়নি। ডাটাবেজে এখনো এই সুবিধা চালু হয়নি — Supabase-এর SQL Editor-এ supabase/migrations/20270103_teacher_status.sql ফাইলটি রান করুন, তারপর আবার চেষ্টা করুন।";

/** True when the error means the status columns do not exist yet (migration not run). */
function isMissingStatusColumnError(error: { code?: string; message?: string }): boolean {
  if (error.code === "PGRST204" || error.code === "42703") return true;
  const message = error.message ?? "";
  return /(status|inactive_reason|inactive_at)/.test(message)
    && /(column|schema cache|does not exist|not found)/i.test(message);
}

/**
 * Activate/deactivate one teacher/staff member.
 * Deactivating requires a reason from TEACHER_INACTIVE_REASONS
 * ("অন্যান্য" may carry free-text detail as "অন্যান্য: detail").
 * Reactivating clears the reason and timestamp.
 * Throws a clear Bangla error if the migration has not been run yet,
 * or if no row came back (RLS silently denying the update).
 */
export async function updateTeacherStatus(
  db: SupabaseClient,
  id: string,
  status: TeacherStatus,
  reason?: string | null,
): Promise<UpdatedTeacherStatus> {
  if (!TEACHER_STATUSES.some((option) => option.value === status)) {
    throw new Error("Invalid teacher status");
  }
  if (!id) throw new Error("শিক্ষক/স্টাফ নির্বাচন করা হয়নি।");

  const trimmedReason = reason?.trim() ?? "";
  if (status === "inactive") {
    const knownReason = TEACHER_INACTIVE_REASONS.some(
      (option) => trimmedReason === option || trimmedReason.startsWith(`${option}:`),
    );
    if (!trimmedReason || !knownReason) {
      throw new Error("নিষ্ক্রিয় করার কারণ নির্বাচন করুন।");
    }
  }

  const payload = status === "inactive"
    ? { status, inactive_reason: trimmedReason, inactive_at: new Date().toISOString() }
    : { status, inactive_reason: null, inactive_at: null };

  const { data, error } = await db.from("teachers")
    .update(payload)
    .eq("id", id)
    .select("id, status, inactive_reason, inactive_at");
  if (error) {
    if (isMissingStatusColumnError(error)) {
      throw new Error(TEACHER_STATUS_MIGRATION_MESSAGE);
    }
    throw error;
  }

  // RLS may return no rows without reporting an error.
  const updated = (data ?? []).find((row) => row.id === id && row.status === status);
  if (!updated) {
    throw new Error("অবস্থা সংরক্ষণ করা যায়নি। তথ্য বা পরিবর্তনের অনুমতি পাওয়া যায়নি। তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।");
  }
  return updated;
}
