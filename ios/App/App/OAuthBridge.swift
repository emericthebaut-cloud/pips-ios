import Foundation
import UIKit
import WebKit
import AuthenticationServices
import Capacitor

final class OAuthBridge: NSObject, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    static let shared = OAuthBridge()
    private var authSession: ASWebAuthenticationSession?
    private weak var webView: WKWebView?

    func attach(to rootViewController: UIViewController?) {
        guard let bridgeVC = rootViewController as? CAPBridgeViewController,
              let wv = bridgeVC.webView else { return }
        if self.webView === wv { return }
        self.webView = wv
        wv.configuration.userContentController.removeScriptMessageHandler(forName: "pipsOAuth")
        wv.configuration.userContentController.add(self, name: "pipsOAuth")
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "pipsOAuth",
              let body = message.body as? [String: Any],
              let urlString = body["url"] as? String,
              let url = URL(string: urlString) else { return }

        let callbackScheme = (body["callbackScheme"] as? String) ?? "com.pips.backgammon"

        DispatchQueue.main.async {
            self.authSession?.cancel()
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    if let callbackURL = callbackURL {
                        let escaped = callbackURL.absoluteString
                            .replacingOccurrences(of: "\\", with: "\\\\")
                            .replacingOccurrences(of: "'", with: "\\'")
                        self?.webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('pips-oauth-callback', { detail: '\(escaped)' }));", completionHandler: nil)
                    } else if let error = error {
                        let nsErr = error as NSError
                        // ASWebAuthenticationSessionError.canceledLogin == 1
                        let isCanceled = (nsErr.domain == ASWebAuthenticationSessionErrorDomain && nsErr.code == 1)
                        let msg = isCanceled ? "" : error.localizedDescription
                            .replacingOccurrences(of: "\\", with: "\\\\")
                            .replacingOccurrences(of: "'", with: "\\'")
                        self?.webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('pips-oauth-error', { detail: '\(msg)' }));", completionHandler: nil)
                    }
                    self?.authSession = nil
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            session.start()
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let win = webView?.window {
            return win
        }
        return UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? UIWindow()
    }
}
