// store/kwameStore.ts
//
// Kwame's chat: the open conversation, the answer streaming in, and the
// drawer's list. Conversations live on the server (signed out: this phone's
// device id); the last ones are kept on the phone for an instant open and for
// reading offline.
import NetInfo from "@react-native-community/netinfo";
import { create } from "zustand";
import { Storage } from "@/app/lib/storage";
import {
  deleteAllConversations,
  deleteConversation,
  getConversation,
  KwameHttpError,
  listConversations,
  sendFeedback,
  streamKwame,
  updateConversation,
  type FeedbackReason,
  type KwameAudioChunk,
  type KwameChatBody,
  type KwameConversationSummary,
  type KwameMessage,
} from "@/services/kwame";

const LIST_KEY = "kwame:list:v1";
const convKey = (id: string) => `kwame:conv:v1:${id}`;
const KEEP = 8;

export interface KwameSendInput {
  text?: string;
  audio?: { base64: string; mime: string; uri?: string; seconds?: number };
  /** Photos (JPEG base64), shown from the phone's copy until the server's is known. */
  images?: { base64: string; uri: string; width?: number; height?: number }[];
}

/** What the screen adds to each message: where the rider is, the voice, the live trip. */
export type KwameExtras = Pick<KwameChatBody, "lat" | "lng" | "voice_settings" | "context" | "speak" | "audio_stream"> & {
  onAudio?: (a: KwameAudioChunk) => void;
  /** Kwame's spoken answer is ready (it plays from the message too). */
  onVoice?: (messageId: string, url: string) => void;
};

interface Failure {
  code: string;
  message: string;
  /** Sends the same thing again. */
  retry: (() => void) | null;
}

interface KwameState {
  conversationId: string | null;
  title: string | null;
  pinned: boolean;
  messages: KwameMessage[];
  loadingConversation: boolean;
  /** The answer being written: its local id, and what Kwame is doing. */
  streaming: { id: string; tool: string | null } | null;
  failure: Failure | null;

  /**
   * Earlier answers to the last question, after Regenerate ("2/2"): kept on
   * the phone for this chat only (the server keeps the latest).
   */
  variants: { anchor: string; list: KwameMessage[]; index: number } | null;

  conversations: KwameConversationSummary[];
  listLoading: boolean;

  hydrate: () => Promise<void>;
  newChat: () => void;
  open: (id: string) => Promise<void>;
  send: (input: KwameSendInput, extras: KwameExtras) => Promise<void>;
  regenerate: (extras: KwameExtras) => Promise<void>;
  showVariant: (index: number) => void;
  edit: (messageId: string, text: string, extras: KwameExtras) => Promise<void>;
  stop: () => void;
  feedback: (messageId: string, value: 1 | -1 | 0, reason?: FeedbackReason) => Promise<void>;
  refreshList: (q?: string) => Promise<KwameConversationSummary[]>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
  rename: (id: string, title: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  removeAll: () => Promise<void>;
}

let controller: AbortController | null = null;
let seq = 0;
const localId = (p: string) => `local-${p}-${Date.now()}-${++seq}`;
const isLocal = (id: string) => id.startsWith("local-");

/** Messages written offline, sent in order once the phone is back online. */
let queue: { uid: string; input: KwameSendInput; extras: KwameExtras }[] = [];
let unsubscribeNet: (() => void) | null = null;

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await Storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  Storage.setItem(key, JSON.stringify(value)).catch(() => {});
}

export const useKwameStore = create<KwameState>((set, get) => {
  /** Keeps the open chat on the phone (the last KEEP chats). */
  const cache = () => {
    const { conversationId, title, pinned, messages, conversations } = get();
    if (!conversationId) return;
    writeJson(convKey(conversationId), { id: conversationId, title, pinned, messages: messages.filter((m) => !isLocal(m.id)).slice(-60) });
    writeJson(LIST_KEY, conversations.slice(0, 50));
    conversations.slice(KEEP).forEach((c) => Storage.removeItem(convKey(c.id)).catch(() => {}));
  };

  const patch = (id: string, fn: (m: KwameMessage) => KwameMessage) =>
    set((s) => ({ messages: s.messages.map((m) => (m.id === id ? fn(m) : m)) }));

  /** One answer: streams into a new assistant message. */
  const run = async (body: KwameChatBody, extras: KwameExtras, userLocalId: string | null, again: () => void) => {
    controller?.abort();
    const ctrl = new AbortController();
    controller = ctrl;
    const aid = localId("a");
    set((s) => ({
      messages: [...s.messages, { id: aid, role: "assistant", text: "", cards: [], suggestions: [], voice: null, sources: [], feedback: null }],
      streaming: { id: aid, tool: null },
      failure: null,
    }));
    let assistantId = aid;
    let failed = false;

    try {
      await streamKwame(
        { ...body, lat: extras.lat, lng: extras.lng, voice_settings: extras.voice_settings, context: extras.context, speak: extras.speak, audio_stream: extras.audio_stream },
        {
          onStart: (e) => {
            set({ conversationId: e.conversation_id });
            if (userLocalId) patch(userLocalId, (m) => ({ ...m, id: String(e.user_message_id) }));
          },
          onTool: (e) => set((s) => (s.streaming ? { streaming: { ...s.streaming, tool: e.label } } : {})),
          onDelta: (t) => {
            patch(assistantId, (m) => ({ ...m, text: m.text + t }));
            set((s) => (s.streaming?.tool ? { streaming: { ...s.streaming, tool: null } } : {}));
          },
          onCard: (card) => patch(assistantId, (m) => ({ ...m, cards: [...m.cards, card] })),
          onSuggestions: (items) => patch(assistantId, (m) => ({ ...m, suggestions: items })),
          onTranscript: (e) => set((s) => ({ messages: s.messages.map((m) => (m.id === String(e.message_id) ? { ...m, text: e.text } : m)) })),
          onAudio: (a) => extras.onAudio?.(a),
          onVoice: (e) => {
            if (!e.url) return;
            patch(assistantId, (m) => ({ ...m, voice: { url: e.url, mime: e.mime, seconds: e.seconds } }));
            extras.onVoice?.(String(e.message_id), e.url);
          },
          onDone: (e) => {
            patch(assistantId, (m) => ({ ...m, id: String(e.message_id), sources: e.sources ?? [] }));
            assistantId = String(e.message_id);
            set({ title: e.title ?? get().title });
          },
          onError: (e) => {
            failed = true;
            set((s) => ({
              messages: s.messages.filter((m) => m.id !== assistantId),
              failure: { code: e.code, message: e.message, retry: again },
            }));
          },
        },
        ctrl.signal,
      );
    } catch (err: any) {
      if (ctrl.signal.aborted) {
        // Stopped by the rider: keep what was written; drop an empty answer.
        set((s) => ({ messages: s.messages.filter((m) => !(m.id === assistantId && !m.text && !m.cards.length)) }));
      } else {
        failed = true;
        const http = err instanceof KwameHttpError ? err : null;
        set((s) => ({
          messages: s.messages.filter((m) => m.id !== assistantId),
          failure: {
            code: http?.code ?? (http ? "http" : "offline"),
            message: http
              ? http.message
              : "I couldn't reach Navigo. Check your connection, then try again.",
            retry: http?.code === "DAILY_LIMIT" ? null : again,
          },
        }));
      }
    } finally {
      if (controller === ctrl) controller = null;
      set({ streaming: null });
    }

    if (!failed) {
      // The drawer's order and titles follow the chat.
      const { conversationId, title, messages } = get();
      if (conversationId) {
        const last = [...messages].reverse().find((m) => m.role === "assistant");
        const entry: KwameConversationSummary = {
          id: conversationId,
          title,
          pinned: get().pinned,
          last_message_at: new Date().toISOString(),
          preview: (last?.text ?? "").replace(/\s+/g, " ").slice(0, 90),
        };
        set((s) => ({ conversations: [entry, ...s.conversations.filter((c) => c.id !== conversationId)] }));
        cache();
      }
    }
  };

  /** Sends one written message (already in the list as `uid`). */
  const deliver = async (uid: string, input: KwameSendInput, extras: KwameExtras) => {
    const text = input.text?.trim() ?? "";
    patch(uid, (m) => (m.pending ? { ...m, pending: undefined } : m));
    const again = () => {
      set((s) => ({ messages: s.messages.filter((m) => m.id !== uid), failure: null }));
      get().send(input, extras);
    };
    await run(
      {
        conversation_id: get().conversationId,
        text: text || undefined,
        audio: input.audio ? { base64: input.audio.base64, mime: input.audio.mime } : undefined,
        images: input.images?.length ? input.images.map((i) => ({ base64: i.base64, mime: "image/jpeg" })) : undefined,
      },
      extras,
      uid,
      again,
    );
    flush();
  };

  /** Sends what's waiting, one at a time, while online. */
  const flush = async () => {
    if (get().streaming || !queue.length) return;
    const net = await NetInfo.fetch().catch(() => null);
    if (net?.isConnected === false) return watchNetwork();
    const next = queue.shift();
    if (next && get().messages.some((m) => m.id === next.uid)) await deliver(next.uid, next.input, next.extras);
    else if (queue.length) flush();
  };

  const watchNetwork = () => {
    if (unsubscribeNet) return;
    unsubscribeNet = NetInfo.addEventListener((st) => {
      if (st.isConnected === false) return;
      unsubscribeNet?.();
      unsubscribeNet = null;
      flush();
    });
  };

  return {
    conversationId: null,
    title: null,
    pinned: false,
    messages: [],
    loadingConversation: false,
    streaming: null,
    failure: null,
    variants: null,
    conversations: [],
    listLoading: false,

    hydrate: async () => {
      const list = await readJson<KwameConversationSummary[]>(LIST_KEY);
      if (list?.length && !get().conversations.length) set({ conversations: list });
    },

    newChat: () => {
      controller?.abort();
      queue = [];
      set({ conversationId: null, title: null, pinned: false, messages: [], streaming: null, failure: null, variants: null });
    },

    open: async (id) => {
      controller?.abort();
      const summary = get().conversations.find((c) => c.id === id);
      queue = [];
      set({ conversationId: id, title: summary?.title ?? null, pinned: summary?.pinned ?? false, messages: [], failure: null, streaming: null, variants: null, loadingConversation: true });
      const cached = await readJson<{ title: string | null; pinned: boolean; messages: KwameMessage[] }>(convKey(id));
      if (cached && get().conversationId === id) set({ messages: cached.messages, title: cached.title, pinned: cached.pinned });
      try {
        const c = await getConversation(id);
        if (get().conversationId !== id) return;
        set({ messages: c.messages, title: c.title, pinned: c.pinned });
        cache();
      } catch (e: any) {
        if (get().conversationId === id && !cached) {
          set({ failure: { code: e?.status === 404 ? "gone" : "offline", message: e?.status === 404 ? "This chat no longer exists." : "Couldn't open this chat. Check your connection.", retry: e?.status === 404 ? null : () => get().open(id) } });
        }
      } finally {
        if (get().conversationId === id) set({ loadingConversation: false });
      }
    },

    send: async (input, extras) => {
      const text = input.text?.trim() ?? "";
      if (!text && !input.audio && !input.images?.length) return;
      const uid = localId("u");
      const net = await NetInfo.fetch().catch(() => null);
      const offline = net?.isConnected === false;
      set((s) => ({
        variants: null,
        failure: null,
        messages: [...s.messages, {
          id: uid, role: "user", text, cards: [], suggestions: [], sources: [], feedback: null, pending: offline || undefined,
          voice: input.audio ? { seconds: input.audio.seconds, uri: input.audio.uri } : null,
          images: input.images?.map((i) => ({ uri: i.uri, width: i.width, height: i.height })),
        }],
      }));
      if (offline || get().streaming || queue.length) {
        queue.push({ uid, input, extras });
        if (offline) watchNetwork();
        return;
      }
      await deliver(uid, input, extras);
    },

    regenerate: async (extras) => {
      const { conversationId, messages, variants } = get();
      if (!conversationId || get().streaming) return;
      const lastUser = messages.map((m) => m.role).lastIndexOf("user");
      if (lastUser < 0) return;
      const anchor = messages[lastUser].id;
      const current = messages.slice(lastUser + 1).find((m) => m.role === "assistant" && !isLocal(m.id));
      const list = variants?.anchor === anchor ? variants.list : current ? [current] : [];
      set({ messages: messages.slice(0, lastUser + 1), variants: list.length ? { anchor, list, index: list.length - 1 } : null });
      await run({ conversation_id: conversationId, regenerate: true }, extras, null, () => get().regenerate(extras));
      const answer = get().messages[get().messages.length - 1];
      if (answer?.role === "assistant" && !isLocal(answer.id) && list.length) {
        const all = [...list, answer];
        set({ variants: { anchor, list: all, index: all.length - 1 } });
      }
    },

    showVariant: (index) => {
      const { variants, messages, streaming } = get();
      if (!variants || streaming || !variants.list[index]) return;
      const at = messages.findIndex((m) => m.id === variants.anchor);
      if (at < 0) return;
      set({ messages: [...messages.slice(0, at + 1), variants.list[index]], variants: { ...variants, index } });
    },

    edit: async (messageId, text, extras) => {
      const { conversationId, messages } = get();
      const i = messages.findIndex((m) => m.id === messageId);
      if (!conversationId || i < 0 || isLocal(messageId)) return;
      const uid = localId("u");
      set({ variants: null, messages: [...messages.slice(0, i), { id: uid, role: "user", text, cards: [], suggestions: [], voice: null, sources: [], feedback: null }] });
      await run({ conversation_id: conversationId, edit_message_id: Number(messageId), text }, extras, uid, () => get().send({ text }, extras));
    },

    stop: () => controller?.abort(),

    feedback: async (messageId, value, reason) => {
      if (isLocal(messageId)) return;
      patch(messageId, (m) => ({ ...m, feedback: value === 0 ? null : value }));
      try {
        await sendFeedback(messageId, value, reason);
        cache();
      } catch {}
    },

    refreshList: async (q) => {
      set({ listLoading: true });
      try {
        const list = await listConversations(q);
        if (!q) {
          set({ conversations: list });
          writeJson(LIST_KEY, list.slice(0, 50));
        }
        return list;
      } catch {
        return q ? [] : get().conversations;
      } finally {
        set({ listLoading: false });
      }
    },

    setPinned: async (id, pinned) => {
      set((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, pinned } : c)), pinned: s.conversationId === id ? pinned : s.pinned }));
      await updateConversation(id, { pinned }).catch(() => {});
      get().refreshList();
    },

    rename: async (id, title) => {
      const t = title.trim();
      if (!t) return;
      set((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, title: t } : c)), title: s.conversationId === id ? t : s.title }));
      await updateConversation(id, { title: t }).catch(() => {});
    },

    remove: async (id) => {
      set((s) => ({ conversations: s.conversations.filter((c) => c.id !== id) }));
      if (get().conversationId === id) get().newChat();
      Storage.removeItem(convKey(id)).catch(() => {});
      await deleteConversation(id).catch(() => {});
      writeJson(LIST_KEY, get().conversations);
    },

    removeAll: async () => {
      const ids = get().conversations.map((c) => c.id);
      get().newChat();
      set({ conversations: [] });
      ids.forEach((id) => Storage.removeItem(convKey(id)).catch(() => {}));
      writeJson(LIST_KEY, []);
      await deleteAllConversations().catch(() => {});
    },
  };
});
