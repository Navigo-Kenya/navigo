// NavigoLiveActivityModule.swift
import ExpoModulesCore
import ActivityKit

public class NavigoLiveActivityModule: Module {
    // Type-erased so the file compiles on iOS < 16.
    private var activityId: String? = nil
    // Why the last start didn't work, for the app's log (nil after a success).
    private var lastError: String? = nil

    public func definition() -> ModuleDefinition {
        Name("NavigoLiveActivity")

        // Synchronous check, no async needed.
        Function("isSupported") { () -> Bool in
            if #available(iOS 16.2, *) {
                return ActivityAuthorizationInfo().areActivitiesEnabled
            }
            return false
        }

        Function("lastError") { () -> String? in
            return self.lastError
        }

        AsyncFunction("startActivity") { (destination: String, state: [String: Any]) async -> Bool in
            guard #available(iOS 16.1, *) else {
                self.lastError = "iOS 16.1 or later is needed"
                return false
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                self.lastError = "Live Activities are off for Navigo (Settings > Navigo > Live Activities)"
                return false
            }

            // End any running activity first.
            if let id = self.activityId {
                for activity in Activity<NavigoActivityAttributes>.activities where activity.id == id {
                    await activity.end(dismissalPolicy: .immediate)
                }
                self.activityId = nil
            }

            let attrs = NavigoActivityAttributes(
                destination: destination,
                sessionId: UUID().uuidString
            )
            let contentState = NavigoLiveActivityModule.buildState(from: state)

            do {
                let activity = try Activity<NavigoActivityAttributes>.request(
                    attributes: attrs,
                    contentState: contentState,
                    pushType: nil
                )
                self.activityId = activity.id
                self.lastError = nil
                return true
            } catch {
                self.lastError = "ActivityKit refused the request: \(error)"
                return false
            }
        }

        AsyncFunction("updateActivity") { (state: [String: Any]) async -> Bool in
            guard #available(iOS 16.1, *) else { return false }
            guard let id = self.activityId else { return false }

            for activity in Activity<NavigoActivityAttributes>.activities where activity.id == id {
                let contentState = NavigoLiveActivityModule.buildState(from: state)
                await activity.update(using: contentState)
                return true
            }
            return false
        }

        AsyncFunction("endActivity") { () async -> Bool in
            guard #available(iOS 16.1, *) else { return false }
            guard let id = self.activityId else { return false }

            for activity in Activity<NavigoActivityAttributes>.activities where activity.id == id {
                await activity.end(dismissalPolicy: .immediate)
                self.activityId = nil
                return true
            }
            self.activityId = nil
            return false
        }
    }

    @available(iOS 16.1, *)
    private static func buildState(from dict: [String: Any]) -> NavigoActivityAttributes.ContentState {
        let epoch = (dict["etaEpoch"] as? Double) ?? Double(dict["etaEpoch"] as? Int ?? 0)
        return NavigoActivityAttributes.ContentState(
            phase:       dict["phase"] as? String ?? "walk",
            title:       dict["title"] as? String ?? "",
            subtitle:    dict["subtitle"] as? String ?? "",
            lineName:    dict["lineName"] as? String ?? "",
            lineColor:   dict["lineColor"] as? String ?? "#FF6F00",
            modeSymbol:  dict["modeSymbol"] as? String ?? "location.fill",
            eta:         epoch > 0 ? Date(timeIntervalSince1970: epoch) : nil,
            minutesLeft: (dict["minutesLeft"] as? Int) ?? Int(dict["minutesLeft"] as? Double ?? -1),
            stopsLeft:   (dict["stopsLeft"] as? Int) ?? Int(dict["stopsLeft"] as? Double ?? -1),
            progress:    dict["progress"] as? Double ?? 0,
            isPaused:    dict["isPaused"] as? Bool ?? false,
            legEnds:     (dict["legEnds"] as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? [],
            legColors:   dict["legColors"] as? [String] ?? [],
            legWalk:     (dict["legWalk"] as? [Any])?.compactMap { ($0 as? NSNumber)?.boolValue } ?? [],
            shortText:   dict["shortText"] as? String ?? ""
        )
    }
}
