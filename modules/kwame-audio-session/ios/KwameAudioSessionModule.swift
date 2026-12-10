// KwameAudioSessionModule.swift
//
// Talking over Kwame in voice mode, on iOS. expo-audio records in the
// .playAndRecord category's default mode, which plays through the earpiece
// and keeps Kwame's own voice in the microphone. While Kwame speaks and the
// rider may talk over him, this puts the session in .voiceChat mode: Apple's
// voice processing (echo cancellation, so the mic hears the rider rather
// than Kwame) and the loudspeaker (.defaultToSpeaker). reset() puts the
// default mode back for ordinary recording and playback.
import AVFoundation
import ExpoModulesCore

public class KwameAudioSessionModule: Module {
    public func definition() -> ModuleDefinition {
        Name("KwameAudioSession")

        /// Call after the recorder is prepared (which sets .playAndRecord) and before it records.
        Function("startVoiceChat") {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .voiceChat, options: KwameAudioSessionModule.options)
            try session.setActive(true)
            // Some routes ignore .defaultToSpeaker until asked again.
            if session.currentRoute.outputs.contains(where: { $0.portType == .builtInReceiver }) {
                try? session.overrideOutputAudioPort(.speaker)
            }
        }

        /// Back to the default mode (the category stays: expo-audio sets it as it needs).
        Function("reset") {
            let session = AVAudioSession.sharedInstance()
            try? session.overrideOutputAudioPort(.none)
            if session.mode == .voiceChat {
                try session.setMode(.default)
            }
        }
    }

    private static var options: AVAudioSession.CategoryOptions {
        // Headphones over Bluetooth keep their music-quality output (A2DP); the phone's mic listens.
        return [.defaultToSpeaker, .allowBluetoothA2DP]
    }
}
