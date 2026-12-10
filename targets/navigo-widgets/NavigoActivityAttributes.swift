// NavigoActivityAttributes.swift
// The journey's Live Activity data. Identical in modules/navigo-live-activity/ios
// and targets/navigo-widgets: the app writes it, the widget reads it.
// JS side: NavActivityState (modules/navigo-live-activity/src), built by
// services/liveActivity.ts.
import ActivityKit
import Foundation

@available(iOS 16.1, *)
public struct NavigoActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// walk | wait | ride | alight | pickup | go | paused | arrived
        public var phase: String
        /// What to do now ("Line 46 to Westlands", "Get off at the next stop").
        public var title: String
        /// The detail under it ("3 stops left · passing Museum Hill").
        public var subtitle: String
        /// The line's short name ("46"), or "".
        public var lineName: String
        /// The line's colour, "#RRGGBB".
        public var lineColor: String
        /// An SF Symbol for the mode ("bus.fill", "figure.walk").
        public var modeSymbol: String
        /// Arrival time; the widget counts down to it on its own. Nil when unknown.
        public var eta: Date?
        /// Minutes to arrival, -1 when unknown.
        public var minutesLeft: Int
        /// Stops left on the ride, -1 when not riding.
        public var stopsLeft: Int
        /// How far along the whole journey, 0–1.
        public var progress: Double
        public var isPaused: Bool
        /// The trip as a track, leg by leg: where each leg ends along it (0–1),
        /// its colour ("#RRGGBB"), and whether it's on foot (drawn dotted).
        public var legEnds: [Double]
        public var legColors: [String]
        public var legWalk: [Bool]
        /// A few words for the Dynamic Island: "12 min", "3 stops", "Next stop".
        public var shortText: String
    }

    public var destination: String
    public var sessionId: String
}
