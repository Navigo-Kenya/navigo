// modules/kwame-audio-session: the voice-chat audio session for talking over
// Kwame in voice mode (iOS only; Android cancels the echo with its
// voice_communication source instead).
import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

const mod = Platform.OS === "ios"
  ? requireOptionalNativeModule<{ startVoiceChat(): void; reset(): void }>("KwameAudioSession")
  : null;

/** Whether this build has the module (an iOS build made after it was added). */
export const hasVoiceChatSession = !!mod;

/** Speaker and echo cancellation while the rider may talk over Kwame. Throws when it can't. */
export function startVoiceChat() {
  mod?.startVoiceChat();
}

/** The default session again. */
export function resetSession() {
  try {
    mod?.reset();
  } catch {}
}
