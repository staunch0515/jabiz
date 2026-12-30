import Capacitor
import UIKit
import UserNotifications

/// Push notifications through Apple's push service (docs/quizbuks/plans/Q49c-2-ios-platform.md; platform decision
/// D69): the web view has no Web Push, so the page hands the platform this device's token through
/// `configureClient({ nativePush })` (quizbuks-web/app/src/native.ts), and the server sends to it through APNs. The
/// token is kept in memory only: iOS gives it again at every registration.
public class NativePushPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativePushPlugin"
    public let jsName = "StoreAppPush"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "token", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unregister", returnType: CAPPluginReturnPromise)
    ]

    /// The one instance, for the app delegate's callbacks.
    static weak var shared: NativePushPlugin?

    private var known: String?
    private var waiting: [(Result<String, Error>) -> Void] = []

    override public func load() {
        NativePushPlugin.shared = self
    }

    /// Asks the person's permission, then Apple's token; `null` when they refuse.
    @objc func register(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
            if let error {
                call.reject(error.localizedDescription)
            } else if !granted {
                call.resolve(["token": NSNull()])
            } else {
                self.deviceToken { result in
                    switch result {
                    case .success(let token): call.resolve(["token": token])
                    case .failure(let error): call.reject(error.localizedDescription)
                    }
                }
            }
        }
    }

    /// This device's token when notifications are allowed; `null` otherwise. Never asks.
    @objc func token(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else {
                call.resolve(["token": NSNull()])
                return
            }
            self.deviceToken { result in
                if case .success(let token) = result { call.resolve(["token": token]) } else { call.resolve(["token": NSNull()]) }
            }
        }
    }

    @objc func unregister(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.unregisterForRemoteNotifications()
            self.known = nil
            call.resolve()
        }
    }

    private func deviceToken(_ done: @escaping (Result<String, Error>) -> Void) {
        DispatchQueue.main.async {
            if let token = self.known {
                done(.success(token))
                return
            }
            self.waiting.append(done)
            if self.waiting.count == 1 { UIApplication.shared.registerForRemoteNotifications() }
        }
    }

    /// From AppDelegate: Apple's token as the platform takes it, lower-case hexadecimal.
    func registered(_ data: Data) {
        let token = data.map { String(format: "%02x", $0) }.joined()
        known = token
        finish(.success(token))
    }

    /// From AppDelegate: no token (no network, or the build has no push entitlement).
    func failed(_ error: Error) {
        finish(.failure(error))
    }

    private func finish(_ result: Result<String, Error>) {
        let callbacks = waiting
        waiting = []
        callbacks.forEach { $0(result) }
    }
}

/// Shows notifications while the app is open, and opens a tapped one's page (its `url`, a path of the takers' app) in
/// the web view.
final class NotificationTaps: NSObject, UNUserNotificationCenterDelegate {
    var openInApp: (URL) -> Void = { _ in }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let path = response.notification.request.content.userInfo["url"] as? String
        if let url = QuizBuksScope.notificationTarget(path) {
            DispatchQueue.main.async { self.openInApp(url) }
        }
        completionHandler()
    }
}
