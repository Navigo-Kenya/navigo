// NavigoLiveActivityWidget.swift
//
// The journey on the lock screen and in the Dynamic Island, as ride apps show a
// trip: what to do now, the line in its colour, minutes left and the arrival,
// and the trip as a track: each leg in its line's colour (walks dotted), the
// changes marked, your vehicle riding it to the pin. "Get off" turns it orange. Data: NavigoActivityAttributes.ContentState,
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
        if !shortText.isEmpty { return shortText }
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

/// Arrival: minutes left, large, and the time. "Next stop" in orange when it's time to get off.
@available(iOS 16.1, *)
struct ArrivalView: View {
    let state: NavigoActivityAttributes.ContentState
    var big: CGFloat = 26

    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            if state.done {
                Image(systemName: "checkmark.circle.fill").font(.system(size: big * 0.9)).foregroundColor(.green)
            } else if state.urgent {
                Text(state.shortLeft.isEmpty ? "Next stop" : state.shortLeft)
                    .font(.system(size: big * 0.62, weight: .heavy, design: .rounded))
                    .foregroundColor(kOrange)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            } else if state.minutesLeft >= 0 {
                HStack(alignment: .firstTextBaseline, spacing: 2) {
                    Text("\(state.minutesLeft)")
                        .font(.system(size: big, weight: .heavy, design: .rounded).monospacedDigit())
                    Text("min").font(.system(size: big * 0.5, weight: .bold, design: .rounded))
                }
            }
            if let eta = state.eta, !state.done {
                Text(eta, style: .time)
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundColor(.secondary)
            }
        }
    }
}

/// The trip as a track: each leg in its colour (walks dotted), the changes as
/// dots, the pin at the end, and your vehicle riding it. What's ahead is faded.
@available(iOS 16.1, *)
struct JourneyTrack: View {
    let state: NavigoActivityAttributes.ContentState
    var height: CGFloat = 26

    private typealias Leg = (start: Double, end: Double, color: Color, walk: Bool)

    private var legs: [Leg] {
        let ends = state.legEnds
        guard !ends.isEmpty else { return [(start: 0, end: 1, color: state.tint, walk: false)] }
        var out: [Leg] = []
        var start = 0.0
        for (i, e) in ends.enumerated() {
            let end = i == ends.count - 1 ? 1 : min(1, max(start, e))
            let hex = i < state.legColors.count ? state.legColors[i] : state.lineColor
            let walk = i < state.legWalk.count ? state.legWalk[i] : false
            out.append((start: start, end: end, color: Color(navigoHex: hex), walk: walk))
            start = end
        }
        return out
    }

    var body: some View {
        GeometryReader { geo in
            let r = height / 2
            let w = max(1, geo.size.width - height)
            let p = min(1, max(0, state.progress))
            let ls = legs
            ZStack(alignment: .topLeading) {
                // The legs: faded ahead, full where you've been.
                ZStack(alignment: .topLeading) {
                    ForEach(0..<ls.count, id: \.self) { i in
                        LegShape(x0: r + ls[i].start * w, x1: r + ls[i].end * w, y: r, walk: ls[i].walk)
                            .stroke(ls[i].color, style: StrokeStyle(lineWidth: ls[i].walk ? 3.5 : 6, lineCap: .round, dash: ls[i].walk ? [0.1, 7] : []))
                    }
                }
                .opacity(0.3)
                ZStack(alignment: .topLeading) {
                    ForEach(0..<ls.count, id: \.self) { i in
                        LegShape(x0: r + ls[i].start * w, x1: r + ls[i].end * w, y: r, walk: ls[i].walk)
                            .stroke(ls[i].color, style: StrokeStyle(lineWidth: ls[i].walk ? 3.5 : 6, lineCap: .round, dash: ls[i].walk ? [0.1, 7] : []))
                    }
                }
                .mask(alignment: .leading) { Rectangle().frame(width: r + p * w) }
                // Where you change.
                ForEach(0..<max(0, ls.count - 1), id: \.self) { i in
                    Circle()
                        .fill(Color(.systemBackground))
                        .overlay(Circle().stroke(Color.secondary, lineWidth: 2))
                        .frame(width: 9, height: 9)
                        .position(x: r + ls[i].end * w, y: r)
                }
                // Where you're going.
                Image(systemName: "mappin.circle.fill")
                    .font(.system(size: height * 0.78, weight: .bold))
                    .foregroundColor(state.done ? .green : kOrange)
                    .background(Circle().fill(Color.white).padding(2))
                    .position(x: r + w, y: r)
                // You.
                if !state.done {
                    ZStack {
                        Circle().fill(Color.white)
                        Circle().stroke(state.tint, lineWidth: 2.5)
                        Image(systemName: state.modeSymbol)
                            .font(.system(size: height * 0.46, weight: .bold))
                            .foregroundColor(state.tint)
                    }
                    .frame(width: height, height: height)
                    .shadow(color: Color.black.opacity(0.18), radius: 2, y: 1)
                    .position(x: r + p * w, y: r)
                }
            }
        }
        .frame(height: height)
    }
}

/// One leg of the track, a straight line.
struct LegShape: Shape {
    let x0: CGFloat
    let x1: CGFloat
    let y: CGFloat
    let walk: Bool

    func path(in rect: CGRect) -> Path {
        var p = Path()
        // Rides leave a hair of room so neighbouring legs read as separate.
        let gap: CGFloat = walk ? 0 : 1.5
        p.move(to: CGPoint(x: x0 + gap, y: y))
        p.addLine(to: CGPoint(x: max(x0 + gap, x1 - gap), y: y))
        return p
    }
}

// ── Lock screen / StandBy ─────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct NavigoLockScreenView: View {
    let context: ActivityViewContext<NavigoActivityAttributes>

    var body: some View {
        let st = context.state
        VStack(alignment: .leading, spacing: 12) {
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
            JourneyTrack(state: st)
            HStack(spacing: 4) {
                Text(context.attributes.destination).font(.caption.weight(.semibold)).foregroundColor(.secondary).lineLimit(1)
                Spacer()
                Text("Navigo").font(.caption2.weight(.bold)).foregroundColor(kOrange)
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
        VStack(alignment: .leading, spacing: 10) {
            Text(st.title)
                .font(.system(size: 16, weight: .bold))
                .foregroundColor(st.urgent ? kOrange : .white)
                .lineLimit(1)
            JourneyTrack(state: st, height: 22)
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
                    ArrivalView(state: context.state, big: 22).padding(.trailing, 4)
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
