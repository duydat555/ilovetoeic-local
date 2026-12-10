package expo.modules.toeicnative

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class ToeicNativeModule : Module() {
  private var track: AudioTrack? = null
  private val generation = AtomicInteger(0)
  private val writer = Executors.newSingleThreadExecutor()
  private val lock = Any()

  private fun output(): AudioTrack = synchronized(lock) {
    track ?: AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(24000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
      .setTransferMode(AudioTrack.MODE_STREAM)
      .setBufferSizeInBytes(maxOf(48000, AudioTrack.getMinBufferSize(24000, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)))
      .build().also { track = it; it.play() }
  }
  private fun flush() { generation.incrementAndGet(); synchronized(lock) { track?.pause(); track?.flush(); track?.play() } }
  private fun close() { generation.incrementAndGet(); synchronized(lock) { track?.pause(); track?.flush(); track?.release(); track = null } }
  override fun definition() = ModuleDefinition {
    Name("ToeicNative")
    AsyncFunction("enqueuePcm") { encoded: String ->
      val bytes = Base64.decode(encoded, Base64.DEFAULT)
      if (bytes.size <= 480000) {
        val turn = generation.get()
        writer.execute {
          if (turn == generation.get()) {
            try {
              val audio = output()
              var offset = 0
              while (offset < bytes.size && turn == generation.get()) {
                val written = audio.write(bytes, offset, minOf(4096, bytes.size - offset), AudioTrack.WRITE_BLOCKING)
                if (written <= 0) break
                offset += written
              }
            } catch (_: IllegalStateException) { /* released during interruption */ }
          }
        }
      }
    }
    AsyncFunction("flushPcm") { flush() }
    AsyncFunction("closePcm") { close() }
    OnDestroy { close(); writer.shutdownNow() }
  }
}
