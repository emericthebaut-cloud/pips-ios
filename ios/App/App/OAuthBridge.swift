import Foundation
import UIKit
import WebKit
import AuthenticationServices
import Capacitor

@objc(PipsViewController)
class PipsViewController: CAPBridgeViewController, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    private var authSession: ASWebAuthenticationSession?
    private var attachedWebView: WKWebView?
    private var didReloadForBridge = false

    override func loadView() {
        super.loadView()
        configureOAuthBridgeIfPossible(allowReload: false)
    }

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        configureOAuthBridgeIfPossible(allowReload: false)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        configureOAuthBridgeIfPossible(allowReload: false)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        configureOAuthBridgeIfPossible(allowReload: true)
    }

    private func findWebView(in root: UIView?) -> WKWebView? {
        guard let root = root else { return nil }
        if let wv = root as? WKWebView { return wv }
        for sub in root.subviews {
            if let found = findWebView(in: sub) { return found }
        }
        return nil
    }

    private func configureOAuthBridgeIfPossible(allowReload: Bool) {
        let targetWebView = self.bridge?.webView ?? self.webView ?? findWebView(in: self.view)
        guard let webView = targetWebView else { return }

        let controller = webView.configuration.userContentController
        if attachedWebView !== webView {
            controller.removeScriptMessageHandler(forName: "pipsOAuth")
            controller.add(self, name: "pipsOAuth")

            let markerScript = WKUserScript(
                source: "window.__PIPS_NATIVE_OAUTH_READY__ = true;",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: false
            )
            controller.addUserScript(markerScript)
            attachedWebView = webView
        }

        webView.evaluateJavaScript("Boolean(window.__PIPS_NATIVE_OAUTH_READY__)") { [weak self, weak webView] result, _ in
            let isReady = (result as? Bool) == true
            if !isReady {
                webView?.evaluateJavaScript("window.__PIPS_NATIVE_OAUTH_READY__ = true;", completionHandler: nil)
                if allowReload, let strongSelf = self, !strongSelf.didReloadForBridge {
                    strongSelf.didReloadForBridge = true
                    webView?.reload()
                }
            }
        }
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
                        let targetWebView = self?.bridge?.webView ?? self?.webView ?? self?.attachedWebView
                        targetWebView?.evaluateJavaScript("window.__pipsOAuthCallback && window.__pipsOAuthCallback(\(json));", completionHandler: nil)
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
