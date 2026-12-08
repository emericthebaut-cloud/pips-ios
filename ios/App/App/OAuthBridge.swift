import Foundation
import UIKit
import WebKit
import AuthenticationServices
import Capacitor

@objc(PipsViewController)
class PipsViewController: CAPBridgeViewController, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    private var authSession: ASWebAuthenticationSession?

    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        config.userContentController.removeScriptMessageHandler(forName: "pipsOAuth")
        config.userContentController.add(self, name: "pipsOAuth")
        let markerScript = WKUserScript(
            source: "window.__PIPS_NATIVE_OAUTH_READY__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        )
        config.userContentController.addUserScript(markerScript)
        return config
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "pipsOAuth",
              let body = message.body as? [String: Any],
              let urlString = body["url"] as? String,
              let url = URL(string: urlString) else {
            return
        }

        let callbackScheme = (body["callbackScheme"] as? String) ?? "com.pips.backgammon"

        DispatchQueue.main.async {
            self.authSession?.cancel()
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    var payload: [String: Any] = [:]
                    if let callbackURL = callbackURL {
                        payload["url"] = callbackURL.absoluteString
                    } else if let error = error {
                        let nsErr = error as NSError
                        if nsErr.domain == ASWebAuthenticationSessionErrorDomain && nsErr.code == 1 {
                            payload["canceled"] = true
                        } else {
                            payload["error"] = error.localizedDescription
                        }
                    } else {
                        payload["error"] = "Erreur inconnue ASWebAuthenticationSession"
                    }

                    if let data = try? JSONSerialization.data(withJSONObject: payload),
                       let json = String(data: data, encoding: .utf8) {
                        self?.webView?.evaluateJavaScript("window.__pipsOAuthCallback && window.__pipsOAuthCallback(\(json));", completionHandler: nil)
                    }
                    self?.authSession = nil
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            _ = session.start()
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return view.window ?? UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? UIWindow()
    }
}
