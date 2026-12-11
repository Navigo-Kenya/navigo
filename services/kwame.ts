// services/kwame.ts
//
// Kwame's api (navigo-api README, "Kwame"): one answer from POST /kwame/chat,
// streamed as server-sent events, and the conversations behind the drawer.
// While signed out, chats belong to this phone (X-Navigo-Device).
import { fetch as expoFetch } from "expo/fetch";
import api, { BASE_URL } from "@/services/apiClient";
import { deviceId } from "@/services/deviceId";
import { useAuthStore } from "@/store/authStore";

// ── What Kwame shows ─────────────────────────────────────────────────────────

export interface KwameEnd { lat: number; lng: number; name: string; id?: string }

/** A stop, as the journey planner returns it inside a leg. */
export interface KwameLegStop { stop_id?: string; name?: string; lat: number; lng: number }

export interface KwameSegment {
  mode: string;
  route_type?: number | null;
  route_name?: string | null;
  route_color?: string | null;
  headsign?: string | null;
  agency_name?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  duration?: number | null;
  distance?: number | null;
  /** [lat, lng] pairs. */
  coordinates?: [number, number][] | null;
  stops?: KwameLegStop[] | null;
  stop_count?: number | null;
  from?: { stop_id?: string; name?: string; lat: number; lng: number } | null;
  to?: { stop_id?: string; name?: string; lat: number; lng: number } | null;
  fare?: { amount?: number; min?: number; max?: number; currency?: string } | null;
  walk_steps?: { instruction?: string; distance?: number }[] | null;
  [key: string]: unknown;
}

export interface KwameJourney {
  summary?: string;
  departure_time?: string | null;
  arrival_time?: string | null;
  total_duration: number;
  total_walk_distance?: number;
  total_distance?: number;
  transfer_count?: number;
  route_badge?: string | null;
  fare?: { min?: number; max?: number; currency?: string } | null;
  segments: KwameSegment[];
  [key: string]: unknown;
}

export interface KwamePlace {
  /** "poi:123" for ours, "google:<id>" otherwise. */
  id: string;
  poi_id: string | null;
  name: string;
  category: string | null;
  kind: string | null;
  address: string | null;
  lat: number;
  lng: number;
  distance_m: number | null;
  rating: { avg: number; count: number; source: "navigo" | "google" } | null;
  open_now: boolean | null;
  hours: { day: string; from?: string | null; to?: string | null; label?: string | null }[] | null;
  photo: { url?: string | null; name?: string | null; credit?: string | null } | null;
  source: "navigo" | "google";
  phone?: string | null;
  website?: string | null;
}

/** A pin on a map card: a place, a rider report (kind "report", its type in report), or a spot inside a venue. */
export type KwamePin = KwameEnd & { kind?: "report" | "venue"; report?: string };

export interface KwameStop { id: string; name: string; lat: number; lng: number; distance_m: number }
/** A departure from a stop: its time ("07:42"), minutes away, and the headway when the line runs by frequency. */
export interface KwameDeparture { time: string; in_min: number; every_min: number | null }

export interface KwameLine {
  id: string; number: string | null; name: string | null; color: string | null; type: number | null;
  /** At a stop (get_stop_departures): the direction, the next departures and why there are none. */
  direction_id?: number;
  headsign?: string | null;
  departures?: KwameDeparture[];
  status?: "scheduled" | "ended" | "not_running_today" | string;
  /** One line in detail (get_line): its ends, how often, first and last trips, a flat fare. */
  agency?: string | null;
  ends?: { from: string; to: string; stops: number; towards: string }[];
  every_min?: string | null;
  first?: string | null;
  last?: string | null;
  fare?: string | null;
}
export interface KwameSavedPlace { id: number; name: string; lat: number; lng: number; pin: string | null }

export type KwameCard =
  | { type: "routes"; id: string; mode: string; from: KwameEnd; to: KwameEnd; journeys: KwameJourney[] }
  | { type: "places"; id: string; query: string; center: { lat: number; lng: number; name?: string | null }; items: KwamePlace[] }
  | { type: "stops"; id: string; center: { lat: number; lng: number }; items: KwameStop[] }
  | { type: "lines"; id: string; stop: { id: string; name: string; lat: number; lng: number } | null; items: KwameLine[]; departures?: boolean }
  | { type: "map"; id: string; title: string; center: { lat: number; lng: number }; zoom: number; pins: KwamePin[]; venue?: string }
  | {
      type: "weather"; id: string; location: string | null; condition: string | null; temperature_c: number | null;
      feels_like_c: number | null; rain_chance_pct: number | null; wind_kmh: number | null; humidity_pct: number | null; is_daytime: boolean | null;
    }
  | { type: "choose_place"; id: string; field: "from" | "to"; unresolved: string; saved_places: KwameSavedPlace[] };

/** A photo with a message: on this phone (uri) until the server's copy is known (url). */
export interface KwameImage { uri?: string; url?: string; width?: number | null; height?: number | null }

/**
 * A voice message (the rider's) or Kwame's spoken answer: its length, the
 * recording on this phone when we have it, and the server's copy (a signed
 * link, a day long) so it plays on any phone.
 */
export interface KwameVoice { seconds?: number; uri?: string; url?: string; mime?: string }

export interface KwameMessage {
  /** The server's id, or a temporary "local-…" one until it's known. */
  id: string;
  role: "user" | "assistant";
  text: string;
  cards: KwameCard[];
  suggestions: string[];
  voice: KwameVoice | null;
  /** Photos sent with the rider's message. */
  images?: KwameImage[];
  sources: string[];
  feedback: 1 | -1 | null;
  created_at?: string | null;
  /** Written while offline: sends itself when the phone is back online. */
  pending?: boolean;
}

export interface KwameConversationSummary {
  id: string;
  title: string | null;
  pinned: boolean;
  last_message_at: string | null;
  preview: string;
}

// ── The stream ───────────────────────────────────────────────────────────────

export interface KwameChatBody {
  conversation_id?: string | null;
  text?: string;
  audio?: { base64: string; mime: string };
  /** Up to 4, JPEG (the server makes them ~1280 px and drops their EXIF). */
  images?: { base64: string; mime: string }[];
  lat?: number;
  lng?: number;
  regenerate?: boolean;
  edit_message_id?: number;
  speak?: boolean;
  /** With speak: the answer spoken sentence by sentence as it's written (voice mode). */
  audio_stream?: boolean;
  voice_settings?: {
    /** One of GET /kwame/voices. */
    voice?: string;
    voice_name?: string;
    speaking_rate?: number;
    pitch?: number;
    language_code?: string;
    response_style?: "casual" | "professional" | "brief";
  };
  context?: Record<string, unknown>;
}

/** Speech in voice mode: in order (seq), a holding phrase first while a tool runs. */
export interface KwameAudioChunk { seq?: number; mime: string; base64: string; holding?: boolean }

export interface KwameStreamHandlers {
  onStart?: (e: { conversation_id: string; user_message_id: number }) => void;
  onTool?: (e: { name: string; label: string }) => void;
  onDelta?: (text: string) => void;
  onCard?: (card: KwameCard) => void;
  onSuggestions?: (items: string[]) => void;
  onTranscript?: (e: { message_id: number; text: string }) => void;
  onAudio?: (e: KwameAudioChunk) => void;
  /** Kwame's spoken answer, kept with it (the rider spoke). */
  onVoice?: (e: { message_id: number; url?: string; mime?: string; seconds?: number }) => void;
  onDone?: (e: { message_id: number; title: string | null; sources: string[] }) => void;
  onError?: (e: { code: string; message: string }) => void;
}

export class KwameHttpError extends Error {
  constructor(public status: number, public code: string | null, message: string) {
    super(message);
  }
}

async function headers(json = true): Promise<Record<string, string>> {
  const h: Record<string, string> = { Accept: "application/json", "X-Navigo-Device": await deviceId() };
  if (json) h["Content-Type"] = "application/json";
  const token = useAuthStore.getState().token;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/**
 * Sends one message and calls the handlers as the answer streams in.
 * Resolves when the stream ends; rejects on a network failure or an HTTP
 * error before the stream starts (KwameHttpError: 429 DAILY_LIMIT, …).
 */
export async function streamKwame(body: KwameChatBody, on: KwameStreamHandlers, signal?: AbortSignal): Promise<void> {
  const res = await expoFetch(`${BASE_URL}/kwame/chat`, {
    method: "POST",
    headers: { ...(await headers()), Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    let msg = "Kwame couldn't answer right now.";
    let code: string | null = null;
    try {
      const j = await res.json();
      msg = j?.message ?? msg;
      code = j?.code ?? null;
    } catch {}
    throw new KwameHttpError(res.status, code, msg);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new KwameHttpError(0, null, "No response body.");
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) return;
    let d: any;
    try {
      d = JSON.parse(data);
    } catch {
      return;
    }
    switch (event) {
      case "start": on.onStart?.(d); break;
      case "tool": on.onTool?.(d); break;
      case "delta": on.onDelta?.(String(d.text ?? "")); break;
      case "card": if (d.card) on.onCard?.(d.card); break;
      case "suggestions": on.onSuggestions?.(Array.isArray(d.items) ? d.items : []); break;
      case "transcript": on.onTranscript?.(d); break;
      case "audio": on.onAudio?.(d); break;
      case "voice": on.onVoice?.(d); break;
      case "done": on.onDone?.(d); break;
      case "error": on.onError?.(d); break;
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let i: number;
    while ((i = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (!block.startsWith(":")) dispatch(block);
    }
  }
  if (buffer.trim() && !buffer.startsWith(":")) dispatch(buffer);
}

// ── Conversations ────────────────────────────────────────────────────────────

const auth = async () => ({ headers: await headers(false) });

export async function listConversations(q?: string): Promise<KwameConversationSummary[]> {
  const res = await api.get<{ data: KwameConversationSummary[] }>("/kwame/conversations", { ...(await auth()), params: q ? { q } : undefined });
  return res.data.data ?? [];
}

export async function getConversation(id: string): Promise<{ id: string; title: string | null; pinned: boolean; messages: KwameMessage[] }> {
  const res = await api.get(`/kwame/conversations/${id}`, await auth());
  const d = res.data.data;
  return { ...d, messages: (d.messages ?? []).map(fromServer) };
}

export async function updateConversation(id: string, patch: { title?: string; pinned?: boolean }) {
  await api.patch(`/kwame/conversations/${id}`, patch, await auth());
}

export async function deleteConversation(id: string) {
  await api.delete(`/kwame/conversations/${id}`, await auth());
}

export async function deleteAllConversations() {
  await api.delete("/kwame/conversations", await auth());
}

export type FeedbackReason = "wrong_route" | "wrong_place" | "outdated" | "not_helpful" | "other";

export async function sendFeedback(messageId: string, value: 1 | -1 | 0, reason?: FeedbackReason) {
  await api.post(`/kwame/messages/${messageId}/feedback`, { value, reason }, await auth());
}

export function fromServer(m: any): KwameMessage {
  return {
    id: String(m.id),
    role: m.role === "user" ? "user" : "assistant",
    text: String(m.text ?? ""),
    cards: Array.isArray(m.cards) ? m.cards : [],
    suggestions: Array.isArray(m.suggestions) ? m.suggestions : [],
    voice: m.voice ?? null,
    images: Array.isArray(m.images) ? m.images : [],
    sources: Array.isArray(m.sources) ? m.sources : [],
    feedback: m.feedback === 1 || m.feedback === -1 ? m.feedback : null,
    created_at: m.created_at ?? null,
  };
}

// ── Voices ───────────────────────────────────────────────────────────────────

export interface KwameVoiceOption {
  id: string;
  name: string;
  gender: "male" | "female" | string;
  accent: string | null;
  trait: string | null;
  /** ElevenLabs: Kwame's best voice, while the month's budget lasts. */
  premium: boolean;
  preview_url: string;
}

export async function listVoices(): Promise<{ voices: KwameVoiceOption[]; default: string; selected: string }> {
  const res = await api.get("/kwame/voices", await auth());
  return { voices: res.data.data ?? [], default: res.data.default, selected: res.data.selected };
}

/** Kwame's settings saved on the account (signed in): the voice, and autoplay of voice replies. */
/** What Kwame may use, from "What Kwame knows" (kept on the account; the server enforces it). */
export type KwameSourceKey = "trips" | "saved" | "calendar" | "location" | "progress" | "memories";
export type KwameSources = Record<KwameSourceKey, boolean>;
export const ALL_SOURCES_ON: KwameSources = { trips: true, saved: true, calendar: true, location: true, progress: true, memories: true };

/** When Kwame speaks up first (api KwameProactive): during a trip, the morning briefing, a slow commute. */
export type KwameProactiveKey = "trip" | "briefing" | "commute";
export type KwameProactive = Record<KwameProactiveKey, boolean>;
export const ALL_PROACTIVE_ON: KwameProactive = { trip: true, briefing: true, commute: true };

export async function getAccountKwameSettings(): Promise<{ voice: string | null; autoplay: boolean; sources: KwameSources; proactive: KwameProactive } | null> {
  if (!useAuthStore.getState().token) return null;
  const res = await api.get("/auth/settings", await auth());
  const k = res.data?.kwame ?? {};
  return {
    voice: k.voice ?? null,
    autoplay: !!k.autoplay,
    sources: { ...ALL_SOURCES_ON, ...(k.sources ?? {}) },
    proactive: { ...ALL_PROACTIVE_ON, ...(k.proactive ?? {}) },
  };
}

export async function saveAccountKwameSettings(patch: { voice?: string | null; autoplay?: boolean; sources?: Partial<KwameSources>; proactive?: Partial<KwameProactive> }) {
  if (!useAuthStore.getState().token) return;
  await api.patch("/auth/settings", { kwame: patch }, await auth());
}

export interface KwameMemory { id: number; kind: string; content: string; source: string; created_at: string }
export interface KwameRoutine { from: string | null; to: string; trips: number; when: string | null; via: string | null }
/** A place Kwame learned from the trips the rider took (api RiderPlace); its label is a guess until confirmed. */
export interface KwameLearnedPlace {
  id: number;
  /** What to call it: the rider's name, else Home or Work, else `near`. */
  name: string;
  near: string;
  label: "home" | "work" | null;
  custom_name: string | null;
  lat: number;
  lng: number;
  trips: number;
  confidence: number;
  confirmed: boolean;
  last_seen_at: string | null;
}
/** A trip the rider repeats between two learned places (api RiderRoutine). */
export interface KwameHabit {
  id: number;
  from: { id: number; name: string };
  to: { id: number; name: string };
  days: "weekdays" | "weekends" | null;
  leave_at: string | null;
  trips: number;
  regularity: number;
  mode: string | null;
  line: string | null;
  last_at: string | null;
  summary: string;
}
export interface KwameKnows {
  memories: KwameMemory[];
  profile: {
    home: { id: number; name: string } | null;
    work: { id: number; name: string } | null;
    routines: KwameRoutine[];
    lines: string[];
    places: KwameLearnedPlace[];
    habits: KwameHabit[];
  };
  sources: KwameSources;
}

/** Everything Kwame knows about the rider ("What Kwame knows"). */
export async function getKwameKnows(): Promise<KwameKnows> {
  const res = await api.get("/user/kwame-memory", await auth());
  const d = res.data ?? {};
  return {
    memories: d.data ?? [],
    profile: { home: null, work: null, routines: [], lines: [], places: [], habits: [], ...(d.profile ?? {}) },
    sources: { ...ALL_SOURCES_ON, ...(d.sources ?? {}) },
  };
}

export async function forgetKwameMemory(id?: number) {
  await api.delete(id == null ? "/user/kwame-memory" : `/user/kwame-memory/${id}`, await auth());
}

/** The rider corrects a learned place: "that's home", a name of their own. Their word is kept. */
export async function updateKwamePlace(id: number, patch: { label?: "home" | "work" | null; custom_name?: string | null; confirmed?: boolean }): Promise<KwameLearnedPlace> {
  const res = await api.patch(`/user/kwame-places/${id}`, patch, await auth());
  return res.data.data;
}

/** "Not a place of mine": never learned again, and its habits go. */
export async function forgetKwamePlace(id: number) {
  await api.delete(`/user/kwame-places/${id}`, await auth());
}

/** Where an answer came from, as the chips under it say. */
export const SOURCE_LABELS: Record<string, string> = {
  navigo: "Navigo places",
  routes: "Navigo routes",
  google: "Google",
  weather: "Weather",
  saved: "Your saved places",
  traffic: "Traffic",
};
