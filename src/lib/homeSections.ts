export type HomeSectionRecord = {
  id?: number;
  section_key: string;
  title: string;
  subtitle?: string;
  content: string;
  image_url?: string;
  additional_data?: any;
  is_active: boolean;
  created_at?: string;
};

const SNAPSHOT_SUFFIX_REGEX = /__\d+_[a-z0-9]+$/;

export function getBaseSectionKey(sectionKey: string): string {
  return sectionKey.replace(SNAPSHOT_SUFFIX_REGEX, "");
}

function isSnapshotKeyFor(candidate: string, baseKey: string): boolean {
  return (
    candidate === baseKey ||
    (candidate.startsWith(`${baseKey}__`) && SNAPSHOT_SUFFIX_REGEX.test(candidate))
  );
}

export function isMissingUpdatedAtTriggerError(
  error: { message?: string } | null | undefined
): boolean {
  const msg = String(error?.message || "").toLowerCase();
  return msg.includes("updated_at") && msg.includes("no field");
}

/**
 * Fetches the latest row for a home section key.
 * Supports both canonical rows (`section_key = 'director'`) and snapshot rows
 * (`section_key = 'director__<ts>_<rand>'`) created when bypassing the live
 * `home_sections` `BEFORE UPDATE` trigger (`NEW.updated_at`).
 */
export async function fetchHomeSection(
  supabaseClient: any,
  baseKey: string
): Promise<HomeSectionRecord | null> {
  const { data, error } = await supabaseClient
    .from("home_sections")
    .select("*")
    .or(`section_key.eq.${baseKey},section_key.like.${baseKey}__%`)
    .order("id", { ascending: false });

  if (error) {
    console.error(`Error fetching home section "${baseKey}":`, error);
    return null;
  }

  if (!Array.isArray(data) || data.length === 0) return null;
  const matched = data.find((row: HomeSectionRecord) =>
    isSnapshotKeyFor(row.section_key, baseKey)
  );
  return matched ? { ...matched, section_key: baseKey } : null;
}

/**
 * Fetches all public home sections keyed by canonical `section_key`,
 * always keeping the highest `id` row when snapshot rows exist.
 */
export async function fetchAllHomeSections(supabaseClient: any): Promise<{
  data: Record<string, HomeSectionRecord>;
  error: any;
}> {
  const { data, error } = await supabaseClient
    .from("home_sections")
    .select("*")
    .order("id", { ascending: false });

  if (error || !Array.isArray(data)) {
    return { data: {}, error };
  }

  const sectionMap: Record<string, HomeSectionRecord> = {};
  for (const row of data as HomeSectionRecord[]) {
    if (
      row.section_key.startsWith("system_secondary_enrollments") ||
      row.section_key.startsWith("system_academic_history")
    ) {
      continue;
    }
    const baseKey = getBaseSectionKey(row.section_key);
    if (!sectionMap[baseKey]) {
      sectionMap[baseKey] = { ...row, section_key: baseKey };
    }
  }

  return { data: sectionMap, error: null };
}

/**
 * Saves a home section safely.
 * 1) Tries standard `.update()` when `existingId` is provided (works cleanly once DB column/trigger is fixed).
 * 2) If live DB rejects with `record "new" has no field "updated_at"`, inserts a new snapshot row FIRST
 *    (zero data-loss) and best-effort deletes older rows for that section.
 */
export async function saveHomeSection(
  supabaseClient: any,
  baseKey: string,
  payload: Partial<HomeSectionRecord>,
  existingId?: number
): Promise<{ data: HomeSectionRecord | null; error: any }> {
  const updateFields = {
    title: payload.title ?? "",
    subtitle: payload.subtitle ?? "",
    content: payload.content ?? "",
    image_url: payload.image_url ?? "",
    additional_data: payload.additional_data ?? {},
    is_active: payload.is_active !== undefined ? payload.is_active : true,
  };

  if (existingId) {
    const { data: updated, error: updateError } = await supabaseClient
      .from("home_sections")
      .update(updateFields)
      .eq("id", existingId)
      .select("*")
      .single();

    if (!updateError) {
      return {
        data: updated ? { ...updated, section_key: baseKey } : null,
        error: null,
      };
    }

    if (!isMissingUpdatedAtTriggerError(updateError)) {
      return { data: null, error: updateError };
    }

    // Fallback: avoid triggering the broken `BEFORE UPDATE` trigger on `home_sections`
    const { data: existingRows } = await supabaseClient
      .from("home_sections")
      .select("id, section_key")
      .or(`section_key.eq.${baseKey},section_key.like.${baseKey}__%`);

    const uniqueSnapshotKey = `${baseKey}__${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const { data: inserted, error: insertError } = await supabaseClient
      .from("home_sections")
      .insert([{ section_key: uniqueSnapshotKey, ...updateFields }])
      .select("*")
      .single();

    if (insertError) {
      return { data: null, error: insertError };
    }

    const oldIds = Array.isArray(existingRows)
      ? existingRows
          .filter(
            (row: { id?: number; section_key: string }) =>
              row.id &&
              row.id !== inserted?.id &&
              isSnapshotKeyFor(row.section_key, baseKey)
          )
          .map((row: { id: number }) => row.id)
      : existingId
      ? [existingId]
      : [];

    if (oldIds.length > 0) {
      try {
        await supabaseClient.from("home_sections").delete().in("id", oldIds);
      } catch {
        // Non-fatal: readers always select the highest `id` per base section_key.
      }
    }

    return {
      data: inserted ? { ...inserted, section_key: baseKey } : null,
      error: null,
    };
  }

  const { data: inserted, error: insertError } = await supabaseClient
    .from("home_sections")
    .insert([{ section_key: baseKey, ...updateFields }])
    .select("*")
    .single();

  return {
    data: inserted ? { ...inserted, section_key: baseKey } : null,
    error: insertError,
  };
}
