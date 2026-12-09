package my.acinyorok.game

import android.content.Context
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import java.io.File
import java.util.Locale

/**
 * Suara "Di mana korang haaa?" dijana sekali dengan Text-to-Speech telefon,
 * disimpan sebagai fail WAV, dan diberi kepada JavaScript (base64) supaya
 * game boleh mainkan dengan kesan gema. Juga getaran telefon.
 */
class VoiceBridge(private val act: MainActivity, private val web: WebView) {

    private var tts: TextToSpeech? = null
    private val file = File(act.cacheDir, "jerit.wav")
    @Volatile private var ready = false

    init {
        tts = TextToSpeech(act) { status ->
            if (status == TextToSpeech.SUCCESS) makeVoice() else emit("none")
        }
    }

    private fun pickLocale(t: TextToSpeech): Locale {
        val tries = listOf(Locale("ms", "MY"), Locale("ms"), Locale("id", "ID"), Locale("in", "ID"))
        for (l in tries) {
            val r = t.isLanguageAvailable(l)
            if (r >= TextToSpeech.LANG_AVAILABLE) return l
        }
        return Locale.getDefault()
    }

    private fun makeVoice() {
        val t = tts ?: return
        t.setLanguage(pickLocale(t))
        t.setPitch(0.62f)
        t.setSpeechRate(0.78f)
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) { ready = file.exists() && file.length() > 0; emit(if (ready) "ready" else "none") }
            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) { emit("none") }
        })
        if (file.exists()) file.delete()
        t.synthesizeToFile("Di mana korang... haaaa?", null, file, "jerit")
    }

    private fun emit(state: String) {
        act.runOnUiThread {
            web.evaluateJavascript("window.voiceEvent && window.voiceEvent('$state')", null)
        }
    }

    @JavascriptInterface
    fun isReady(): Boolean = ready

    @JavascriptInterface
    fun getVoice(): String {
        if (!ready) return ""
        return try { Base64.encodeToString(file.readBytes(), Base64.NO_WRAP) } catch (e: Exception) { "" }
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun vibrate(ms: Int) {
        val v = act.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
        act.runOnUiThread {
            v.vibrate(VibrationEffect.createOneShot(ms.toLong().coerceIn(10L, 1000L), VibrationEffect.DEFAULT_AMPLITUDE))
        }
    }

    fun shutdown() {
        try { tts?.shutdown() } catch (_: Exception) {}
        tts = null
    }
}
