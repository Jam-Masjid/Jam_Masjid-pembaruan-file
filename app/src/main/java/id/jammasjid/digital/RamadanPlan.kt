package id.jammasjid.digital

import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.UUID

/** The seasonal plan is optional, versioned, bounded, and independent of the regular schedule. */
internal object RamadanPlan {
    private val time = Regex("([01][0-9]|2[0-3]):[0-5][0-9]")
    private val date = Regex("20[0-9]{2}-[0-9]{2}-[0-9]{2}")
    val photo = Regex("[a-f0-9]{32}\\.jpg")
    private val kinds = setOf("Kultum Tarawih", "Kajian Subuh", "Kajian menjelang berbuka", "Pengajian", "Lainnya")
    private fun exact(obj: JSONObject, vararg keys: String) = obj.length() == keys.size && keys.all { obj.has(it) }
    private fun integer(v: Any?, lo: Int, hi: Int): Boolean =
        v is Number && v.toDouble().isFinite() && v.toDouble() % 1.0 == 0.0 && v.toDouble() in lo.toDouble()..hi.toDouble()
    private fun validTime(v: Any?) = v is String && (v.isEmpty() || time.matches(v))
    private fun text(v: Any?, max: Int) = v is String && v.length <= max && v.none { it.code in 0..31 || it.code == 127 }
    private fun validDate(v: String): Boolean = date.matches(v) && try {
        SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }.parse(v) != null
    } catch (_: Exception) { false }

    fun valid(raw: Any?): Boolean {
        if (raw !is String || raw.length > 20000 || raw.toByteArray(Charsets.UTF_8).size > 24000) return false
        if (raw.isEmpty()) return true
        return try {
            val p = JSONObject(raw)
            if (!exact(p, "enabled", "start", "days", "mode", "duration", "countdown", "imsakOffset", "rows") ||
                p.opt("enabled") !is Boolean || p.opt("countdown") !is Boolean || p.opt("start") !is String ||
                !(p.getString("start").isEmpty() && !p.getBoolean("enabled") || validDate(p.getString("start"))) ||
                !integer(p.opt("days"), 29, 30) ||
                p.opt("mode") !in setOf("combined", "schedule", "poster", "alternate", "calendar") ||
                !integer(p.opt("duration"), 5, 120) || !integer(p.opt("imsakOffset"), 5, 30)) return false
            val rows = p.optJSONArray("rows") ?: return false
            if (rows.length() != p.getInt("days")) return false
            (0 until rows.length()).all { i ->
                val r = rows.optJSONObject(i) ?: return@all false
                val times = r.optJSONArray("times") ?: return@all false
                val image = r.opt("photo")
                exact(r, "times", "name", "theme", "kind", "eventTime", "photo", "photoType") &&
                    times.length() == 8 && (0 until times.length()).all { j -> validTime(times.opt(j)) } &&
                    text(r.opt("name"), 80) && text(r.opt("theme"), 120) && r.opt("kind") in kinds &&
                    validTime(r.opt("eventTime")) && image is String && (image.isEmpty() || photo.matches(image)) &&
                    r.opt("photoType") in setOf("portrait", "poster")
            }
        } catch (_: Exception) { false }
    }
}

/** JPEGs are kept on this TV only; nothing here enters the photo slideshow or Cloudflare. */
internal class RamadanMedia(filesDir: File) {
    private val dir = File(filesDir, "ramadan_media").apply { mkdirs() }
    @Synchronized
    fun upload(dataUrl: String): String {
        require(dataUrl.length <= 480000 && dataUrl.startsWith("data:image/jpeg;base64,"))
        val bytes = Base64.decode(dataUrl.substringAfter(','), Base64.DEFAULT)
        require(bytes.size in 4..350000 && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte())
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        require(opts.outMimeType == "image/jpeg" && opts.outWidth in 1..1600 && opts.outHeight in 1..1600)
        require((dir.listFiles()?.sumOf { it.length() } ?: 0L) + bytes.size <= 64L * 1024 * 1024)
        val id = UUID.randomUUID().toString().replace("-", "") + ".jpg"
        val target = File(dir, id)
        val temp = File(dir, id + ".tmp")
        try {
            temp.writeBytes(bytes)
            check(temp.renameTo(target))
        } finally { temp.delete() }
        return id
    }
    fun find(id: String): File? = if (RamadanPlan.photo.matches(id)) File(dir, id).takeIf { it.isFile } else null
}
