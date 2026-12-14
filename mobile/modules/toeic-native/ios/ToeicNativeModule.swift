import ExpoModulesCore
import UIKit

public final class ToeicNativeModule: Module {
  private let output = PcmOutput()
  public func definition() -> ModuleDefinition {
    Name("ToeicNative")
    Events("micBuffer")
    OnCreate {
      self.output.onMic = { [weak self] data in
        let encoded = data.base64EncodedString()
        DispatchQueue.main.async { self?.sendEvent("micBuffer", ["data": encoded]) }
      }
    }
    AsyncFunction("startMic") { try self.output.startMic() }.runOnQueue(.main)
    AsyncFunction("stopMic") { self.output.stopMic() }.runOnQueue(.main)
    AsyncFunction("enqueuePcm") { (base64: String) in try self.output.enqueue(base64) }.runOnQueue(.main)
    AsyncFunction("flushPcm") { self.output.flush() }.runOnQueue(.main)
    AsyncFunction("closePcm") { self.output.close() }.runOnQueue(.main)
    OnDestroy { self.output.close() }
    AsyncFunction("capabilities") { () -> [String: Any] in
      var supportsGlass = false
      if #available(iOS 26.0, *) { supportsGlass = true }
      return [
        "liquidGlass": supportsGlass,
        "reduceMotion": UIAccessibility.isReduceMotionEnabled,
        "reduceTransparency": UIAccessibility.isReduceTransparencyEnabled,
        "voiceOver": UIAccessibility.isVoiceOverRunning
      ]
    }.runOnQueue(.main)
    AsyncFunction("answerFeedback") { (correct: Bool) in
      let feedback = UINotificationFeedbackGenerator()
      feedback.prepare()
      feedback.notificationOccurred(correct ? .success : .warning)
    }.runOnQueue(.main)
  }
}
