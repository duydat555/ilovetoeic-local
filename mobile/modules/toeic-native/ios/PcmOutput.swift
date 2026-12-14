import AVFoundation
import Foundation

// One audio engine for the whole voice call, so the microphone and the assistant's voice share a single
// session. Server voice frames are little-endian PCM16, 24 kHz, mono. The microphone goes out as
// PCM16, 16 kHz, mono, with the system's voice processing on (echo cancellation + automatic gain).
// Capturing through a separate recorder (expo-audio: .record/.measurement) used to be cut off by the
// playback session switch and delivered speech far too quiet for the server to notice.
final class PcmOutput {
  private var engine: AVAudioEngine?
  private var player: AVAudioPlayerNode?
  private var micOn = false
  private var converter: AVAudioConverter?
  private var observer: NSObjectProtocol?
  var onMic: ((Data) -> Void)?
  private let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1)!
  private let micFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!

  private func build(withMic: Bool) throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
    try session.setActive(true)
    let newEngine = AVAudioEngine()
    if withMic { try newEngine.inputNode.setVoiceProcessingEnabled(true) }
    let node = AVAudioPlayerNode()
    newEngine.attach(node)
    newEngine.connect(node, to: newEngine.mainMixerNode, format: format)
    if withMic { try installTap(on: newEngine) }
    try newEngine.start()
    engine = newEngine
    player = node
    micOn = withMic
    observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: newEngine, queue: .main) { [weak self] _ in
      // A route change (headphones, Bluetooth) stops the engine: bring it back so the call goes on.
      guard let self, let engine = self.engine, !engine.isRunning else { return }
      try? engine.start()
      if self.player?.isPlaying == false { self.player?.play() }
    }
  }

  private func installTap(on engine: AVAudioEngine) throws {
    let input = engine.inputNode
    let hardware = input.outputFormat(forBus: 0)
    guard hardware.sampleRate > 0,
          let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: hardware.sampleRate, channels: 1, interleaved: false),
          let converter = AVAudioConverter(from: mono, to: micFormat) else {
      throw NSError(domain: "ToeicNative", code: 1, userInfo: [NSLocalizedDescriptionKey: "Không tìm thấy micro trên thiết bị."])
    }
    self.converter = converter
    input.installTap(onBus: 0, bufferSize: 2048, format: hardware) { [weak self] buffer, _ in
      self?.emit(buffer, mono: mono)
    }
  }

  private func emit(_ buffer: AVAudioPCMBuffer, mono: AVAudioFormat) {
    guard micOn, let converter, let source = buffer.floatChannelData?[0], buffer.frameLength > 0,
          let single = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buffer.frameLength),
          let target = single.floatChannelData?[0] else { return }
    // Voice processing may hand over several channels: the first one carries the voice.
    target.update(from: source, count: Int(buffer.frameLength))
    single.frameLength = buffer.frameLength
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * micFormat.sampleRate / mono.sampleRate) + 16
    guard let out = AVAudioPCMBuffer(pcmFormat: micFormat, frameCapacity: capacity) else { return }
    var fed = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      if fed { status.pointee = .noDataNow; return nil }
      fed = true
      status.pointee = .haveData
      return single
    }
    guard error == nil, out.frameLength > 0, let samples = out.int16ChannelData?[0] else { return }
    let data = Data(bytes: samples, count: Int(out.frameLength) * 2)
    onMic?(data)
  }

  func startMic() throws {
    if micOn { return }
    // Voice processing has to be switched on before the engine is built: rebuild any playback-only engine.
    if engine != nil { teardown() }
    try build(withMic: true)
  }

  func stopMic() {
    guard micOn else { return }
    engine?.inputNode.removeTap(onBus: 0)
    micOn = false
    converter = nil
  }

  func enqueue(_ base64: String) throws {
    guard let data = Data(base64Encoded: base64), !data.isEmpty, data.count <= 480000 else { return }
    if engine == nil { try build(withMic: false) }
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

  private func teardown() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    if micOn { engine?.inputNode.removeTap(onBus: 0) }
    player?.stop()
    engine?.stop()
    player = nil
    engine = nil
    converter = nil
    micOn = false
  }

  func close() {
    let wasOpen = engine != nil
    teardown()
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
