// NavigoLiveActivityWidget.swift
//
// The journey on the lock screen and in the Dynamic Island, as ride apps show a
// trip: what to do now, the line in its colour, stops or minutes left, the
// arrival time counting down on its own, and how far along you are.
// "Get off" turns the card orange. Data: NavigoActivityAttributes.ContentState,
// written by the app (services/liveActivity.ts).
import SwiftUI
import WidgetKit
import ActivityKit

private let kOrange = Color(red: 1, green: 0.435, blue: 0)

private extension Color {
    /// "#RRGGBB" → Color (Navigo orange when it can't be read).
    init(navigoHex hex: String) {
        let h = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard h.count == 6, let v = UInt32(h, radix: 16) else { self = kOrange; return }
        self = Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

@available(iOS 16.1, *)
private extension NavigoActivityAttributes.ContentState {
    var tint: Color { phase == "alight" ? kOrange : Color(navigoHex: lineColor) }
    var urgent: Bool { phase == "alight" }
    var done: Bool { phase == "arrived" }
    /// Short, for the Dynamic Island's right side: stops on a ride, else minutes.
    var shortLeft: String {
        if stopsLeft >= 0 && (phase == "ride" || phase == "alight") { return stopsLeft <= 1 ? "Next" : "\(stopsLeft) stops" }
        if minutesLeft >= 0 && !done { return minutesLeft == 0 ? "Now" : "\(minutesLeft) min" }
        return done ? "Here" : ""
    }
}

// ── Pieces ────────────────────────────────────────────────────────────────────

/// The mode in the line's colour, with the line's number when there is one.
@available(iOS 16.1, *)
struct ModeBadge: View {
    let state: NavigoActivityAttributes.ContentState
    var compact = false

    var body: some View {
        HStack(spacing: 3) {
            Image(systemName: state.modeSymbol)
                .font(.system(size: compact ? 11 : 15, weight: .semibold))
            if !state.lineName.isEmpty {
                Text(state.lineName)
                    .font(.system(size: compact ? 11 : 14, weight: .heavy, design: .rounded))
                    .lineLimit(1)
            }
        }
        .foregroundColor(.white)
        .padding(.horizontal, compact ? 6 : 8)
        .frame(minWidth: compact ? 22 : 40, minHeight: compact ? 20 : 34)
        .background(RoundedRectangle(cornerRadius: compact ? 6 : 10, style: .continuous).fill(state.tint))
    }
}

/// Arrival: the time, and a countdown iOS keeps running between updates.
@available(iOS 16.1, *)
struct ArrivalView: View {
    let state: NavigoActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            if let eta = state.eta, !state.done {
                Text(eta, style: .time)
                    .font(.system(size: 17, weight: .bold).monospacedDigit())
                Text(eta, style: .relative)
                    .font(.caption2.monospacedDigit())
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.trailing)
            } else if state.done {
                Image(systemName: "checkmark.circle.fill").font(.title3).foregroundColor(.green)
            }
        }
    }
}

/// How far along the journey, in the line's colour.
@available(iOS 16.1, *)
struct JourneyBar: View {
    let state: NavigoActivityAttributes.ContentState

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.12))
                Capsule().fill(state.tint)
                    .frame(width: max(6, geo.size.width * min(1, max(0, state.progress))))
            }
        }
        .frame(height: 5)
    }
}

// ── Lock screen / StandBy ─────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct NavigoLockScreenView: View {
    let context: ActivityViewContext<NavigoActivityAttributes>

    var body: some View {
        let st = context.state
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                ModeBadge(state: st)
                VStack(alignment: .leading, spacing: 2) {
                    Text(st.title)
                        .font(.system(size: 17, weight: .bold))
                        .foregroundColor(st.urgent ? kOrange : .primary)
                        .lineLimit(1)
                    if !st.subtitle.isEmpty {
                        Text(st.subtitle)
                            .font(.subheadline)
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 6)
                ArrivalView(state: st)
            }
            JourneyBar(state: st)
            HStack(spacing: 4) {
                Image(systemName: "mappin.circle.fill").font(.caption2).foregroundColor(.secondary)
                Text(context.attributes.destination).font(.caption).foregroundColor(.secondary).lineLimit(1)
                Spacer()
                Text("Navigo").font(.caption2.weight(.semibold)).foregroundColor(kOrange)
            }
        }
        .padding(16)
    }
}

// ── Dynamic Island ────────────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct NavigoCompactLeading: View {
    let context: ActivityViewContext<NavigoActivityAttributes>
    var body: some View { ModeBadge(state: context.state, compact: true) }
}

@available(iOS 16.1, *)
struct NavigoCompactTrailing: View {
    let context: ActivityViewContext<NavigoActivityAttributes>
    var body: some View {
        Text(context.state.shortLeft)
            .font(.caption2.weight(.semibold).monospacedDigit())
            .foregroundColor(context.state.tint)
    }
}

@available(iOS 16.1, *)
struct NavigoMinimal: View {
    let context: ActivityViewContext<NavigoActivityAttributes>
    var body: some View {
        Image(systemName: context.state.modeSymbol).foregroundColor(context.state.tint)
    }
}

@available(iOS 16.1, *)
struct NavigoExpanded: View {
    let context: ActivityViewContext<NavigoActivityAttributes>
    var body: some View {
        let st = context.state
        VStack(alignment: .leading, spacing: 8) {
            Text(st.title)
                .font(.system(size: 16, weight: .bold))
                .foregroundColor(st.urgent ? kOrange : .white)
                .lineLimit(1)
            if !st.subtitle.isEmpty {
                Text(st.subtitle).font(.subheadline).foregroundColor(.secondary).lineLimit(1)
            }
            JourneyBar(state: st)
        }
        .padding(.horizontal, 6)
    }
}

// ── The widget ────────────────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct NavigoLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NavigoActivityAttributes.self) { context in
            NavigoLockScreenView(context: context)
                .activityBackgroundTint(Color(.systemBackground).opacity(0.92))
                .activitySystemActionForegroundColor(kOrange)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ModeBadge(state: context.state).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ArrivalView(state: context.state).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    NavigoExpanded(context: context)
                }
            } compactLeading: {
                NavigoCompactLeading(context: context)
            } compactTrailing: {
                NavigoCompactTrailing(context: context)
            } minimal: {
                NavigoMinimal(context: context)
            }
            .keylineTint(context.state.tint)
        }
    }
}
