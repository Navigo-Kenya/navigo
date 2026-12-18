// NavigoLiveUpdateModule.kt
//
// The journey as an Android 16 Live Update, the way ride apps show a trip:
// a chip in the status bar ("12 min", "Next stop"), and at the top of the
// shade the trip as a track: each leg in its line's colour (walks grey), the
// changes as points, and Navigo's own vehicle glyph riding it to the end.
// Android 15 and older keep the notifee notification (services/liveActivity).
// Data: the same ActivityContent the iOS Live Activity reads.
package expo.modules.navigoliveupdate

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.Icon
import android.os.Build
import androidx.core.graphics.PathParser
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL_ID = "navigation-progress"
private const val NOTIFICATION_ID = 20611
private const val TRACK = 1000
private const val ORANGE = 0xFFFF6F00.toInt()
// As components/icons/Icon.tsx draws them.
private const val STROKE = 1.9f
private const val DUOTONE = 0.18f

private class Part(val k: String, val d: String, val w: Float = STROKE)
private class Glyph(val solid: Boolean, val parts: List<Part>)

// Generated from components/icons/glyphs.ts (navigo-icons): the modes, and the pin for the end.
private val GLYPHS: Map<String, Glyph> = mapOf(
        "bus" to Glyph(false, listOf(
            Part("shape", "M6.4 3.4h11.2a2 2 0 0 1 2 2V17a1.4 1.4 0 0 1-1.4 1.4H5.8A1.4 1.4 0 0 1 4.4 17V5.4a2 2 0 0 1 2-2Z"),
            Part("knock", "M9.2 5.8h5.6"),
            Part("knock", "M7 8.4h10v4.2H7Z"),
            Part("solid", "M6.65 15.3a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("solid", "M15.25 15.3a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("knock", "M10.8 15.3h2.4"),
            Part("line", "M6.9 18.4v2M17.1 18.4v2"),
            Part("line", "M4.4 8.6H3v2.4M19.6 8.6H21v2.4")
        )),
        "train" to Glyph(false, listOf(
            Part("shape", "M8.6 3.4h6.8a3.8 3.8 0 0 1 3.8 3.8v8.8a1.6 1.6 0 0 1-1.6 1.6H6.4A1.6 1.6 0 0 1 4.8 16V7.2a3.8 3.8 0 0 1 3.8-3.8Z"),
            Part("knock", "M7.3 7.6c3-.9 6.4-.9 9.4 0v3.4H7.3Z"),
            Part("solid", "M7.250000000000001 14.2a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("solid", "M14.649999999999999 14.2a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("line", "M8.2 17.6 6.6 20.6M15.8 17.6l1.6 3M7.6 19.4h8.8")
        )),
        "walk" to Glyph(false, listOf(
            Part("solid", "M11.4 4.3a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0Z"),
            Part("line", "M12.5 8.2 10.7 13.4l3 2.5 1 4.7M10.7 13.4l-2.4 7M12.5 8.2l3 2.8 2.5.6M12.5 8.2 9.3 9.8l-1.5 2.8")
        )),
        "car" to Glyph(false, listOf(
            Part("shape", "M3.8 12.6 5.5 8.3A2 2 0 0 1 7.36 7h9.28a2 2 0 0 1 1.86 1.3l1.7 4.3v3.9a1.2 1.2 0 0 1-1.2 1.2H5a1.2 1.2 0 0 1-1.2-1.2Z"),
            Part("knock", "M6.5 11.8 7.7 8.9h8.6l1.2 2.9Z"),
            Part("solid", "M5.8500000000000005 14.6a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("solid", "M16.05 14.6a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"),
            Part("knock", "M10.5 14.8h3"),
            Part("line", "M6.2 17.7v1.9M17.8 17.7v1.9"),
            Part("line", "M3.9 10.6H2.6M20.1 10.6h1.3")
        )),
        "bicycle" to Glyph(false, listOf(
            Part("line", "M2.4 16.2a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0Z"),
            Part("line", "M14.799999999999999 16.2a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0Z"),
            Part("line", "M5.8 16.2h5.8L9.4 9.4M9.4 9.4h6.8M11.6 16.2l4.6-6.8M5.8 16.2l3.6-6.8M16.2 9.4l2 6.8M15.4 6.8h2.6M8 9.4h2.8")
        )),
        "motorbike" to Glyph(false, listOf(
            Part("line", "M2.2 16.8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z"),
            Part("line", "M15.400000000000002 16.8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z"),
            Part("shape", "M7 12.6c.4-1.1 1.4-1.8 2.6-1.8h3.6l1.7 1.9h3.5l-.9 2.6c-.3.8-1.1 1.3-1.9 1.3H8.4Z"),
            Part("line", "M5.4 16.8 7.2 12.8M18.6 16.8 16.4 8.6M14.4 7.4h3.1l.5 1.4"),
            Part("solid", "M8.85 4.2a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0Z"),
            Part("line", "M10.4 6.8 9.6 10.6M10.4 7.2l3.6 1.1 1.2-.6")
        )),
        "boat" to Glyph(false, listOf(
            Part("shape", "M3.4 13.4h17.2l-2.3 4.1a1.6 1.6 0 0 1-1.4.8H7.1a1.6 1.6 0 0 1-1.4-.8Z"),
            Part("line", "M6.8 13.4V9.6a1 1 0 0 1 1-1h8.4a1 1 0 0 1 1 1v3.8M10.4 8.6V6h3.2v2.6"),
            Part("line", "M3.2 21.2c1.5 0 1.5-.9 2.95-.9s1.45.9 2.95.9 1.45-.9 2.9-.9 1.45.9 2.9.9 1.45-.9 2.95-.9 1.45.9 2.95.9")
        )),
        "airplane" to Glyph(true, listOf(
            Part("shape", "M12 2.8c.85 0 1.5.8 1.5 1.8v5.1l7 4.2v1.9l-7-2.1v4.5l2.2 1.7v1.6L12 20.6l-3.7.9v-1.6l2.2-1.7v-4.5l-7 2.1v-1.9l7-4.2V4.6c0-1 .65-1.8 1.5-1.8Z")
        )),
        "location" to Glyph(true, listOf(
            Part("shape", "M12 21.2s-6.6-6.1-6.6-11.1a6.6 6.6 0 0 1 13.2 0c0 5-6.6 11.1-6.6 11.1Z"),
            Part("knock", "M9.6 10.1a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0Z")
        ))
)

class NavigoLiveUpdateModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No React context")

  override fun definition() = ModuleDefinition {
    Name("NavigoLiveUpdate")

    /** Android 16 and later. */
    Function("isSupported") {
      Build.VERSION.SDK_INT >= 36
    }

    Function("show") { state: Map<String, Any?> ->
      if (Build.VERSION.SDK_INT < 36) return@Function false
      show(state)
      true
    }

    Function("cancel") {
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    }
  }

  @android.annotation.TargetApi(36)
  private fun show(st: Map<String, Any?>) {
    val ctx = context
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Trip progress", NotificationManager.IMPORTANCE_LOW).apply {
        setSound(null, null)
        enableVibration(false)
        setShowBadge(false)
      })
    }

    val phase = st["phase"] as? String ?: "walk"
    val title = st["title"] as? String ?: ""
    val subtitle = st["subtitle"] as? String ?: ""
    val destination = st["destination"] as? String ?: ""
    val arrive = st["arrive"] as? String ?: ""
    val short = st["shortText"] as? String ?: ""
    val glyph = st["glyph"] as? String ?: "location"
    val arrived = phase == "arrived"
    val tint = if (phase == "alight") ORANGE else color(st["lineColor"], ORANGE)
    val progress = ((st["progress"] as? Number)?.toDouble() ?: 0.0).coerceIn(0.0, 1.0)
    val ends = (st["legEnds"] as? List<*>)?.mapNotNull { (it as? Number)?.toDouble() } ?: emptyList()
    val colors = (st["legColors"] as? List<*>)?.map { color(it, ORANGE) } ?: emptyList()

    // The track: one segment a leg, points where you change.
    val style = Notification.ProgressStyle().setStyledByProgress(true)
    if (ends.isNotEmpty()) {
      var start = 0
      val segments = ArrayList<Notification.ProgressStyle.Segment>()
      val points = ArrayList<Notification.ProgressStyle.Point>()
      ends.forEachIndexed { i, e ->
        val end = if (i == ends.lastIndex) TRACK else minOf(TRACK - 1, maxOf(start, (e * TRACK).toInt()))
        // A leg too short to see is folded into the next.
        if (end <= start) return@forEachIndexed
        segments.add(Notification.ProgressStyle.Segment(end - start).setColor(colors.getOrElse(i) { tint }))
        if (i < ends.lastIndex) points.add(Notification.ProgressStyle.Point(end).setColor(colors.getOrElse(i + 1) { tint }))
        start = end
      }
      if (start < TRACK) segments.add(Notification.ProgressStyle.Segment(TRACK - start).setColor(tint))
      style.setProgressSegments(segments)
      style.setProgressPoints(points)
    } else {
      style.setProgressSegments(listOf(Notification.ProgressStyle.Segment(TRACK).setColor(tint)))
    }
    style.setProgress((progress * TRACK).toInt())
    style.setProgressTrackerIcon(Icon.createWithBitmap(tracker(glyph, tint)))
    style.setProgressEndIcon(Icon.createWithBitmap(endPin()))

    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val open = launch?.let { PendingIntent.getActivity(ctx, NOTIFICATION_ID, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }

    val b = Notification.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(smallIcon(ctx))
      .setContentTitle(title)
      .setContentText(subtitle.ifEmpty { if (destination.isNotEmpty()) "To $destination" else "" })
      .setStyle(style)
      .setColor(tint)
      .setCategory(Notification.CATEGORY_NAVIGATION)
      .setOnlyAlertOnce(true)
      .setOngoing(!arrived)
    setRequestPromotedOngoingCompat(b, !arrived)
    if (arrive.isNotEmpty()) b.setSubText(arrive)
    if (short.isNotEmpty()) b.setShortCriticalText(short)
    if (open != null) b.setContentIntent(open)
    nm.notify(NOTIFICATION_ID, b.build())
  }

  private fun setRequestPromotedOngoingCompat(builder: Notification.Builder, requested: Boolean) {
    try {
      val method = Notification.Builder::class.java.getMethod(
        "setRequestPromotedOngoing",
        Boolean::class.javaPrimitiveType
      )
      method.invoke(builder, requested)
    } catch (_: ReflectiveOperationException) {
      builder.extras.putBoolean("android.requestPromotedOngoing", requested)
    }
  }

  private fun smallIcon(ctx: Context): Int {
    val id = ctx.resources.getIdentifier("ic_notification", "drawable", ctx.packageName)
    return if (id != 0) id else ctx.applicationInfo.icon
  }

  private fun color(v: Any?, fallback: Int): Int = try {
    (v as? String)?.let { Color.parseColor(if (it.startsWith("#")) it else "#$it") } ?: fallback
  } catch (_: IllegalArgumentException) {
    fallback
  }

  /** The vehicle on the track: Navigo's glyph in white on a disc of the line's colour, with a white edge. */
  private fun tracker(name: String, tint: Int): Bitmap {
    val px = 96
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val disc = Paint(Paint.ANTI_ALIAS_FLAG)
    disc.color = Color.WHITE
    c.drawCircle(px / 2f, px / 2f, px / 2f, disc)
    disc.color = tint
    c.drawCircle(px / 2f, px / 2f, px / 2f - 6f, disc)
    drawGlyph(c, GLYPHS[name] ?: GLYPHS.getValue("location"), Color.WHITE, tint, inset = px * 0.2f, size = px * 0.6f)
    return bmp
  }

  /** The end of the track: the destination pin. */
  private fun endPin(): Bitmap {
    val px = 72
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    drawGlyph(Canvas(bmp), GLYPHS.getValue("location"), ORANGE, Color.WHITE, inset = 0f, size = px.toFloat())
    return bmp
  }

  /** Draws a glyph as Icon.tsx does: shapes filled (lightly when not solid) and outlined, lines, dots, and knock-outs in `knock`. */
  private fun drawGlyph(c: Canvas, g: Glyph, ink: Int, knock: Int, inset: Float, size: Float) {
    val scale = size / 24f
    c.save()
    c.translate(inset, inset)
    c.scale(scale, scale)
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      color = ink
    }
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = ink }
    for (p in g.parts) {
      val path = try { PathParser.createPathFromPathData(p.d) } catch (_: RuntimeException) { null } ?: continue
      when (p.k) {
        "line" -> { stroke.strokeWidth = p.w; stroke.color = ink; c.drawPath(path, stroke) }
        "solid" -> { fill.alpha = 255; c.drawPath(path, fill) }
        "knock" -> { stroke.strokeWidth = p.w; stroke.color = if (g.solid) knock else ink; c.drawPath(path, stroke) }
        else -> {
          fill.alpha = if (g.solid) 255 else (DUOTONE * 255).toInt()
          c.drawPath(path, fill)
          fill.alpha = 255
          stroke.strokeWidth = STROKE; stroke.color = ink
          c.drawPath(path, stroke)
        }
      }
    }
    c.restore()
  }
}