import AVFoundation
import Foundation

// Server voice frames are little-endian PCM16, 24 kHz, mono.
final class PcmOutput {
  private var engine: AVAudioEngine?
  private var player: AVAudioPlayerNode?
  private let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1)!

  func enqueue(_ base64: String) throws {
    guard let data = Data(base64Encoded: base64), !data.isEmpty, data.count <= 480000 else { return }
    if engine == nil {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
      try session.setActive(true)
      let newEngine = AVAudioEngine()
      let node = AVAudioPlayerNode()
      newEngine.attach(node)
      newEngine.connect(node, to: newEngine.mainMixerNode, format: format)
      try newEngine.start()
      engine = newEngine
      player = node
    }
    let count = data.count / 2
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)), let channel = buffer.floatChannelData?[0] else { return }
    buffer.frameLength = AVAudioFrameCount(count)
    data.withUnsafeBytes { bytes in
      for i in 0..<count {
        let low = UInt16(bytes[i * 2])
        let high = UInt16(bytes[i * 2 + 1]) << 8
        channel[i] = Float(Int16(bitPattern: low | high)) / 32768.0
      }
    }
    player?.scheduleBuffer(buffer, completionHandler: nil)
    if player?.isPlaying == false { player?.play() }
  }
  func flush() { player?.stop() }
  func close() {
    let wasOpen = engine != nil
    player?.stop()
    engine?.stop()
    player = nil
    engine = nil
    // The call session (playAndRecord + voiceChat) plays everything else quietly and through the
    // earpiece-style voice path. Give the phone its normal media session back.
    if wasOpen {
      let session = AVAudioSession.sharedInstance()
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      try? session.setCategory(.playback, mode: .default, options: [.duckOthers])
      try? session.setActive(true)
    }
  }
}
