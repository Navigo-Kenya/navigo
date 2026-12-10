// KwameVoiceLiveActivity.swift
//
// Talking to Kwame, outside the app: on the lock screen and in the Dynamic
// Island while a voice session runs. Kwame's mark, what he's doing
// (listening, thinking, speaking, muted), how long you've been talking, and
// Mute and End (iOS 17+; the buttons run KwameVoiceButton here, which tells
// the app through a Darwin notification). Data: KwameVoiceAttributes, written
// by the app (services/kwameVoiceActivity.ts).
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private let kOrange = Color(red: 1, green: 0.435, blue: 0)
private let kRed = Color(red: 0.863, green: 0.149, blue: 0.149)

// ── Kwame's mark (navigo-icons "kwame": a map pin with a spark) ──────────────

/// Drawn on a 24-unit square, like the icon; fill it with `eoFill` so the spark is cut out.
struct KwameMark: Shape {
    func path(in rect: CGRect) -> Path {
        let sx = rect.width / 24, sy = rect.height / 24
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * sx, y: rect.minY + y * sy) }
        var path = Path()
        // The pin.
        path.move(to: p(12, 21.2))
        path.addCurve(to: p(5.2, 10), control1: p(12, 21.2), control2: p(5.2, 15.3))
        path.addCurve(to: p(12, 3.2), control1: p(5.2, 6.2443), control2: p(8.2443, 3.2))
        path.addCurve(to: p(18.8, 10), control1: p(15.7557, 3.2), control2: p(18.8, 6.2443))
        path.addCurve(to: p(12, 21.2), control1: p(18.8, 15.3), control2: p(12, 21.2))
        path.closeSubpath()
        // The spark.
        path.move(to: p(12, 7.2))
        path.addCurve(to: p(14.7, 9.9), control1: p(12.35, 8.75), control2: p(13.15, 9.55))
        path.addCurve(to: p(12, 12.6), control1: p(13.15, 10.25), control2: p(12.35, 11.05))
        path.addCurve(to: p(9.3, 9.9), control1: p(11.65, 11.05), control2: p(10.85, 10.25))
        path.addCurve(to: p(12, 7.2), control1: p(10.85, 9.55), control2: p(11.65, 8.75))
        path.closeSubpath()
        return path
    }
}

@available(iOS 16.1, *)
struct KwameAvatar: View {
    let muted: Bool
    var size: CGFloat = 44

    var body: some View {
        ZStack {
            Circle().fill(muted ? Color.gray : kOrange)
            KwameMark()
                .fill(Color.white, style: FillStyle(eoFill: true))
                .frame(width: size * 0.62, height: size * 0.62)
        }
        .frame(width: size, height: size)
    }
}

@available(iOS 16.1, *)
private extension KwameVoiceAttributes.ContentState {
    /// What he's doing, as a symbol.
    var symbol: String {
        if muted { return "mic.slash.fill" }
        switch phase {
        case "listening": return "waveform"
        case "thinking": return "ellipsis"
        case "speaking": return "speaker.wave.2.fill"
        default: return "mic.fill"
        }
    }
}

// ── The buttons (iOS 17) ─────────────────────────────────────────────────────

@available(iOS 17.0, *)
struct KwameVoiceButton: AppIntent {
    static var title: LocalizedStringResource = "Kwame voice"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Action")
    var action: String

    init() {}

    init(action: String) {
        self.action = action
    }

    func perform() async throws -> some IntentResult {
        let name = action == "end" ? KwameVoiceSignal.end : KwameVoiceSignal.mute
        CFNotificationCenterPostNotification(
            CFNotificationCenterGetDarwinNotifyCenter(),
            CFNotificationName(name as CFString),
            nil, nil, true
        )
        return .result()
    }
}

/// Mute and End, round like a call's (iOS 17+; nothing on 16, where the activity only shows the state).
@available(iOS 16.1, *)
struct KwameVoiceButtons: View {
    let state: KwameVoiceAttributes.ContentState
    var size: CGFloat = 44

    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 10) {
                Button(intent: KwameVoiceButton(action: "mute")) {
                    Image(systemName: state.muted ? "mic.slash.fill" : "mic.fill")
                        .font(.system(size: size * 0.4, weight: .semibold))
                        .foregroundColor(state.muted ? .black : .white)
                        .frame(width: size, height: size)
                        .background(Circle().fill(state.muted ? Color.white : Color.white.opacity(0.18)))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(state.muted ? "Unmute" : "Mute")
                Button(intent: KwameVoiceButton(action: "end")) {
                    Image(systemName: "xmark")
                        .font(.system(size: size * 0.38, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: size, height: size)
                        .background(Circle().fill(kRed))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("End")
            }
        }
    }
}

// ── Lock screen ──────────────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct KwameVoiceLockScreen: View {
    let context: ActivityViewContext<KwameVoiceAttributes>

    var body: some View {
        let st = context.state
        HStack(spacing: 12) {
            KwameAvatar(muted: st.muted)
            VStack(alignment: .leading, spacing: 2) {
                Text("Kwame")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundColor(.white)
                HStack(spacing: 5) {
                    Image(systemName: st.symbol).font(.system(size: 11, weight: .semibold)).foregroundColor(st.muted ? .gray : kOrange)
                    Text(st.status).font(.subheadline).foregroundColor(.white.opacity(0.7))
                    Text("·").foregroundColor(.white.opacity(0.5))
                    Text(context.attributes.startedAt, style: .timer)
                        .font(.subheadline.monospacedDigit())
                        .foregroundColor(.white.opacity(0.7))
                }
                .lineLimit(1)
            }
            Spacer(minLength: 6)
            KwameVoiceButtons(state: st)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
    }
}

// ── The widget ───────────────────────────────────────────────────────────────

@available(iOS 16.1, *)
struct KwameVoiceLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: KwameVoiceAttributes.self) { context in
            KwameVoiceLockScreen(context: context)
                .activityBackgroundTint(Color.black.opacity(0.72))
                .activitySystemActionForegroundColor(kOrange)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 8) {
                        KwameAvatar(muted: context.state.muted, size: 36)
                        Text("Kwame").font(.system(size: 16, weight: .semibold))
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.attributes.startedAt, style: .timer)
                        .font(.system(size: 15, weight: .semibold).monospacedDigit())
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 64)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Image(systemName: context.state.symbol).foregroundColor(context.state.muted ? .gray : kOrange)
                        Text(context.state.status).font(.subheadline).foregroundColor(.secondary)
                        Spacer()
                        KwameVoiceButtons(state: context.state, size: 38)
                    }
                    .padding(.horizontal, 6)
                }
            } compactLeading: {
                KwameMark()
                    .fill(kOrange, style: FillStyle(eoFill: true))
                    .frame(width: 18, height: 18)
            } compactTrailing: {
                Image(systemName: context.state.symbol)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(context.state.muted ? .gray : kOrange)
            } minimal: {
                KwameMark()
                    .fill(kOrange, style: FillStyle(eoFill: true))
                    .frame(width: 16, height: 16)
            }
            .keylineTint(kOrange)
        }
    }
}
