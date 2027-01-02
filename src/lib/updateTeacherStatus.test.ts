import { createClient } from "@supabase/supabase-js";
import {
  TEACHER_STATUS_MIGRATION_MESSAGE,
  updateTeacherStatus,
} from "./updateTeacherStatus";
import type { TeacherStatus } from "./teacherStatus";

function clientWithResponse(body: unknown, status = 200) {
  const fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json" },
  }));
  const db = createClient("https://test.supabase.co", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
  });
  return { db, fetch };
}

describe("teacher status updates", () => {
  it("deactivates with reason and timestamp, requesting verification", async () => {
    const row = {
      id: "one", status: "inactive",
      inactive_reason: "পদত্যাগ করেছেন", inactive_at: "2027-01-03T00:00:00.000Z",
    };
    const { db, fetch } = clientWithResponse([row]);
    const result = await updateTeacherStatus(db, "one", "inactive", "পদত্যাগ করেছেন");
    expect(result).toEqual(row);
    const [url, request] = fetch.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/rest/v1/teachers");
    expect(parsed.searchParams.get("id")).toBe("eq.one");
    expect(parsed.searchParams.get("select")).toBe("id,status,inactive_reason,inactive_at");
    expect(request.method).toBe("PATCH");
    const body = JSON.parse(request.body);
    expect(body.status).toBe("inactive");
    expect(body.inactive_reason).toBe("পদত্যাগ করেছেন");
    expect(typeof body.inactive_at).toBe("string");
    expect(Number.isNaN(Date.parse(body.inactive_at))).toBe(false);
  });

  it("accepts অন্যান্য with free-text detail", async () => {
    const { db, fetch } = clientWithResponse([{
      id: "one", status: "inactive",
      inactive_reason: "অন্যান্য: বিদেশে চলে গেছেন", inactive_at: "2027-01-03T00:00:00.000Z",
    }]);
    await updateTeacherStatus(db, "one", "inactive", "অন্যান্য: বিদেশে চলে গেছেন");
    expect(JSON.parse(fetch.mock.calls[0][1].body).inactive_reason)
      .toBe("অন্যান্য: বিদেশে চলে গেছেন");
  });

  it("reactivates clearing reason and timestamp", async () => {
    const row = { id: "one", status: "active", inactive_reason: null, inactive_at: null };
    const { db, fetch } = clientWithResponse([row]);
    expect(await updateTeacherStatus(db, "one", "active")).toEqual(row);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      status: "active", inactive_reason: null, inactive_at: null,
    });
  });

  it("does not report success when row access is denied silently", async () => {
    const { db } = clientWithResponse([]);
    await expect(updateTeacherStatus(db, "one", "inactive", "বরখাস্ত"))
      .rejects.toThrow(/সংরক্ষণ করা যায়নি/);
  });

  it("tells the owner to run the migration when the columns are missing", async () => {
    const { db } = clientWithResponse({
      code: "PGRST204",
      message: "Could not find the 'status' column of 'teachers' in the schema cache",
    }, 400);
    await expect(updateTeacherStatus(db, "one", "inactive", "বরখাস্ত"))
      .rejects.toThrow(TEACHER_STATUS_MIGRATION_MESSAGE);
  });

  it("rejects other database failures unchanged", async () => {
    const { db } = clientWithResponse({ code: "42501", message: "permission denied" }, 403);
    await expect(updateTeacherStatus(db, "one", "inactive", "বরখাস্ত"))
      .rejects.toMatchObject({ code: "42501" });
  });

  it("does not write without a reason, with an unknown reason, or for invalid input", async () => {
    const { db, fetch } = clientWithResponse([]);
    await expect(updateTeacherStatus(db, "one", "inactive"))
      .rejects.toThrow("নিষ্ক্রিয় করার কারণ নির্বাচন করুন।");
    await expect(updateTeacherStatus(db, "one", "inactive", "  "))
      .rejects.toThrow("নিষ্ক্রিয় করার কারণ নির্বাচন করুন।");
    await expect(updateTeacherStatus(db, "one", "inactive", "মনগড়া কারণ"))
      .rejects.toThrow("নিষ্ক্রিয় করার কারণ নির্বাচন করুন।");
    await expect(updateTeacherStatus(db, "", "active")).rejects.toThrow();
    await expect(updateTeacherStatus(db, "one", "unknown" as TeacherStatus))
      .rejects.toThrow("Invalid teacher status");
    expect(fetch).not.toHaveBeenCalled();
  });
});
