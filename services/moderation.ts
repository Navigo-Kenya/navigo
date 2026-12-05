// services/moderation.ts
//
// Reporting content and blocking riders (App Store guideline 1.2, Google Play's
// user-generated content policy). The API does the filtering: once signed-in
// riders report something or block its author, the lists they load leave it
// out. store/moderationStore hides it at once, before the next load.
import { fetchApi } from "./apiClient";

/** What can be reported (api ModerationService::TYPES). */
export type ReportableType =
  | "place_review"
  | "place_photo"
  | "stop_review"
  | "stop_photo"
  | "transit_report"
  | "walkway_report"
  | "user";

export type ReportReason = "spam" | "offensive" | "harassment" | "false" | "inappropriate" | "privacy" | "other";

/** A piece of content someone can report, or whose author they can block. */
export interface ModerationTarget {
  type: ReportableType;
  id: string;
  /** "review", "photo", "report", "profile": used in the sheet's wording. */
  noun: string;
  /** The author's first name when riders can see it; omitted for anonymous content. */
  authorName?: string | null;
  /** The author's user id when the list shows it (leaderboard), to hide them at once. */
  authorId?: number | null;
}

const PHOTO_TYPES: ReportableType[] = ["place_photo", "stop_photo", "user"];

/** The reasons offered for a type of content, in the order shown. */
export function reasonsFor(type: ReportableType): { key: ReportReason; label: string; hint: string }[] {
  const all: { key: ReportReason; label: string; hint: string; only?: ReportableType[]; not?: ReportableType[] }[] = [
    { key: "offensive", label: "Offensive or hateful", hint: "Insults, slurs, hate against a group" },
    { key: "harassment", label: "Harassment or bullying", hint: "Targets or threatens a person" },
    { key: "inappropriate", label: "Inappropriate photo", hint: "Nudity, violence, or not of this place", only: PHOTO_TYPES },
    { key: "false", label: "False or misleading", hint: "Didn't happen, wrong place, fake review", not: ["user"] },
    { key: "spam", label: "Spam or advertising", hint: "Ads, links, the same thing again and again" },
    { key: "privacy", label: "Personal information", hint: "Someone's face, number plate, phone or address" },
    { key: "other", label: "Something else", hint: "Tell us below" },
  ];
  return all.filter((r) => (!r.only || r.only.includes(type)) && (!r.not || !r.not.includes(type)));
}

export async function reportContent(target: ModerationTarget, reason: ReportReason, details?: string): Promise<string> {
  const res = await fetchApi<{ message: string }>("/moderation/reports", {
    method: "POST",
    body: { type: target.type, id: String(target.id), reason, details: details?.trim() || undefined },
  });
  return res.message;
}

/** Blocks the author of the content (the server finds them; anonymous content stays anonymous). */
export async function blockAuthor(target: Pick<ModerationTarget, "type" | "id">): Promise<{ id: number; message: string }> {
  const res = await fetchApi<{ data: { id: number }; message: string }>("/moderation/blocks", {
    method: "POST",
    body: { type: target.type, id: String(target.id) },
  });
  return { id: res.data.id, message: res.message };
}

export interface BlockedRider {
  id: number;
  /** Blocked from an anonymous report: the name is never shown. */
  anonymous: boolean;
  user: { name: string; avatar: string | null } | null;
  created_at: string | null;
}

export async function listBlocks(): Promise<BlockedRider[]> {
  const res = await fetchApi<{ data: BlockedRider[] }>("/moderation/blocks");
  return res.data ?? [];
}

export async function unblock(blockId: number): Promise<void> {
  await fetchApi(`/moderation/blocks/${blockId}`, { method: "DELETE" });
}
