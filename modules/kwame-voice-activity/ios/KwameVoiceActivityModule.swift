// KwameVoiceActivityModule.swift
//
// Starts, updates and ends Kwame's voice Live Activity
// (targets/navigo-widgets/KwameVoiceLiveActivity.swift draws it), and passes
// its Mute and End buttons on to JS as "onAction" events.
import ExpoModulesCore
import ActivityKit
import Foundation

public class KwameVoiceActivityModule: Module {
    private var activityId: String? = nil
    private var observing = false

    public func definition() -> ModuleDefinition {
        Name("KwameVoiceActivity")

        Events("onAction")

        OnStartObserving {
            self.observe()
        }

        OnStopObserving {
            self.unobserve()
        }

        OnDestroy {
            self.unobserve()
        }

        Function("isSupported") { () -> Bool in
            if #available(iOS 16.2, *) {
                return ActivityAuthorizationInfo().areActivitiesEnabled
            }
            return false
        }

        AsyncFunction("start") { (status: String, phase: String, muted: Bool, startedAt: Double) async -> Bool in
            guard #available(iOS 16.2, *) else { return false }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
            // One at a time: anything left from before goes.
            for activity in Activity<KwameVoiceAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            let attrs = KwameVoiceAttributes(startedAt: Date(timeIntervalSince1970: startedAt))
            let state = KwameVoiceAttributes.ContentState(phase: phase, status: status, muted: muted)
            do {
                let activity = try Activity<KwameVoiceAttributes>.request(
                    attributes: attrs,
                    content: ActivityContent(state: state, staleDate: nil),
                    pushType: nil
                )
                self.activityId = activity.id
                return true
            } catch {
                return false
            }
        }

        AsyncFunction("update") { (status: String, phase: String, muted: Bool, startedAt: Double) async -> Bool in
            guard #available(iOS 16.2, *) else { return false }
            guard let id = self.activityId else { return false }
            let state = KwameVoiceAttributes.ContentState(phase: phase, status: status, muted: muted)
            for activity in Activity<KwameVoiceAttributes>.activities where activity.id == id {
                await activity.update(ActivityContent(state: state, staleDate: nil))
                return true
            }
            return false
        }

        AsyncFunction("end") { () async -> Bool in
            guard #available(iOS 16.2, *) else { return false }
            self.activityId = nil
            for activity in Activity<KwameVoiceAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            return true
        }
    }

    // ── The buttons ───────────────────────────────────────────────────────────

    private func observe() {
        guard !observing else { return }
        observing = true
        let center = CFNotificationCenterGetDarwinNotifyCenter()
        let me = Unmanaged.passUnretained(self).toOpaque()
        for name in [KwameVoiceSignal.mute, KwameVoiceSignal.end] {
            CFNotificationCenterAddObserver(center, me, { _, observer, name, _, _ in
                guard let observer = observer, let cfName = name?.rawValue else { return }
                let module = Unmanaged<KwameVoiceActivityModule>.fromOpaque(observer).takeUnretainedValue()
                let action = (cfName as String) == KwameVoiceSignal.end ? "end" : "mute"
                DispatchQueue.main.async {
                    module.sendEvent("onAction", ["action": action])
                }
            }, name as CFString, nil, .deliverImmediately)
        }
    }

    private func unobserve() {
        guard observing else { return }
        observing = false
        CFNotificationCenterRemoveEveryObserver(CFNotificationCenterGetDarwinNotifyCenter(), Unmanaged.passUnretained(self).toOpaque())
    }
}
