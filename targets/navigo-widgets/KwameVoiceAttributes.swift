// KwameVoiceAttributes.swift
// A voice session with Kwame on the lock screen and in the Dynamic Island.
// Identical in modules/kwame-voice-activity/ios and targets/navigo-widgets:
// the app writes it, the widget reads it. JS side: services/kwameVoiceActivity.ts.
import ActivityKit
import Foundation

@available(iOS 16.1, *)
public struct KwameVoiceAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// idle | listening | thinking | speaking
        public var phase: String
        /// "Listening", "Thinking", "Speaking", "Muted".
        public var status: String
        public var muted: Bool
    }

    /// When the session began: the lock screen counts up from it.
    public var startedAt: Date
}

/// The Live Activity's buttons reach the app as Darwin notifications (the
/// widget runs the button's intent in its own process; the app is running,
/// with its audio session, while the activity shows).
public enum KwameVoiceSignal {
    public static let mute = "ke.co.navigo.kwame.voice.mute"
    public static let end = "ke.co.navigo.kwame.voice.end"
}
