import AuthenticationServices
import Capacitor
import UIKit

/// Signing in through Google, Apple, Facebook or LINE in the system's browser (docs/quizbuks/plans/Q49c-2-ios-platform.md;
/// platform decision D68): providers refuse to sign in inside an embedded web view. The page asks for it through
/// `configureClient({ openAuthorization })` (quizbuks-web/app/src/native.ts); the provider, or the server after Apple's
/// form post, sends the browser to the entry's callback page, which this session catches (an https callback, so no
/// other app can claim it) and opens in the app's own web view, where the round trip's binder is kept.
public class NativeAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "NativeAuthPlugin"
    public let jsName = "StoreAppAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    /// Opens the callback in the app's web view (QuizBuksViewController.open).
    var openInApp: (URL) -> Void = { _ in }
    private var session: ASWebAuthenticationSession?

    @objc func open(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), url.scheme == "https" else {
            call.reject("not an https address")
            return
        }
        DispatchQueue.main.async {
            self.session?.cancel()
            let session = ASWebAuthenticationSession(
                url: url,
                callback: .https(host: QuizBuksScope.host, path: QuizBuksScope.callbackPath)
            ) { [weak self] callback, error in
                DispatchQueue.main.async {
                    self?.session = nil
                    if let callback, QuizBuksScope.isCallback(callback) {
                        self?.openInApp(callback)
                        call.resolve(["cancelled": false])
                    } else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                        // The person closed the sheet: the page stays on the sign-in page, its buttons ready again.
                        call.resolve(["cancelled": true])
                    } else {
                        call.reject(error?.localizedDescription ?? "sign-in did not complete")
                    }
                }
            }
            // Safari's own sign-ins (Google, Apple) are reused: one tap instead of a password.
            session.prefersEphemeralWebBrowserSession = false
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("sign-in could not start")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
