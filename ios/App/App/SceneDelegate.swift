import UIKit
import WebKit
import AuthenticationServices
import Capacitor

@objc(PipsOAuthPlugin)
public class PipsOAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "PipsOAuthPlugin"
    public let jsName = "PipsOAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startAuth", returnType: CAPPluginReturnPromise)
    ]

    private var authSession: ASWebAuthenticationSession?

    @objc func startAuth(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
            call.reject("URL OAuth invalide")
            return
        }
        let callbackScheme = call.getString("callbackScheme") ?? "com.pips.backgammon"

        DispatchQueue.main.async {
            self.authSession?.cancel()
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    if let callbackURL = callbackURL {
                        call.resolve(["url": callbackURL.absoluteString])
                    } else if let error = error {
                        let nsErr = error as NSError
                        if nsErr.domain == ASWebAuthenticationSessionErrorDomain && nsErr.code == 1 {
                            call.resolve(["canceled": true])
                        } else {
                            call.reject(error.localizedDescription)
                        }
                    } else {
                        call.reject("Erreur inconnue ASWebAuthenticationSession")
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

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let win = self.bridge?.viewController?.view.window {
            return win
        }
        return UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? UIWindow()
    }
}

private final class PipsOAuthHandler: NSObject, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    static let shared = PipsOAuthHandler()
    private var authSession: ASWebAuthenticationSession?
    private weak var targetWebView: WKWebView?
    private weak var anchorViewController: UIViewController?
    private var injectedControllers = NSHashTable<WKUserContentController>.weakObjects()

    func attach(to webView: WKWebView, anchorVC: UIViewController?) {
        let installClosure = {
            self.targetWebView = webView
            if let anchorVC = anchorVC {
                self.anchorViewController = anchorVC
            }

            let controller = webView.configuration.userContentController
            controller.removeScriptMessageHandler(forName: "pipsOAuth")
            controller.add(self, name: "pipsOAuth")

            if !self.injectedControllers.contains(controller) {
                self.injectedControllers.add(controller)
                let markerScript = WKUserScript(
                    source: "window.__PIPS_NATIVE_OAUTH_READY__ = true;",
                    injectionTime: .atDocumentStart,
                    forMainFrameOnly: false
                )
                controller.addUserScript(markerScript)
            }

            webView.evaluateJavaScript("window.__PIPS_NATIVE_OAUTH_READY__ = true;", completionHandler: nil)
        }

        if Thread.isMainThread {
            installClosure()
        } else {
            DispatchQueue.main.async(execute: installClosure)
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
                        self?.targetWebView?.evaluateJavaScript("window.__pipsOAuthCallback && window.__pipsOAuthCallback(\(json));", completionHandler: nil)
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
        if let win = anchorViewController?.view.window {
            return win
        }
        return UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? UIWindow()
    }
}

private func findAllWebViews(in root: UIView?) -> [WKWebView] {
    guard let root = root else { return [] }
    var result: [WKWebView] = []
    if let wv = root as? WKWebView {
        result.append(wv)
    }
    for sub in root.subviews {
        result.append(contentsOf: findAllWebViews(in: sub))
    }
    return result
}

func PipsInstallOAuthBridgeEverywhere(window: UIWindow?) {
    let apply = {
        let scenesWindows = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
        let allWindows = Array(Set(([window].compactMap { $0 }) + scenesWindows))

        for win in allWindows {
            var stack: [UIViewController] = [win.rootViewController].compactMap { $0 }
            while let vc = stack.popLast() {
                if let capVC = vc as? CAPBridgeViewController {
                    capVC.bridge?.registerPluginInstance(PipsOAuthPlugin())
                    if let wv = capVC.bridge?.webView ?? capVC.webView {
                        PipsOAuthHandler.shared.attach(to: wv, anchorVC: capVC)
                    }
                }
                for wv in findAllWebViews(in: vc.view) {
                    PipsOAuthHandler.shared.attach(to: wv, anchorVC: vc)
                }
                if let presented = vc.presentedViewController {
                    stack.append(presented)
                }
                stack.append(contentsOf: vc.children)
            }
            for wv in findAllWebViews(in: win) {
                PipsOAuthHandler.shared.attach(to: wv, anchorVC: win.rootViewController)
            }
        }
    }

    if Thread.isMainThread {
        apply()
    } else {
        DispatchQueue.main.async(execute: apply)
    }
}

@objc(PipsViewController)
class PipsViewController: CAPBridgeViewController {
    private var pollTimer: Timer?

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        self.bridge?.registerPluginInstance(PipsOAuthPlugin())
        installNow()
        startPolling()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        self.bridge?.registerPluginInstance(PipsOAuthPlugin())
        installNow()
        startPolling()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        installNow()
        startPolling()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        installNow()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        installNow()
        startPolling()
    }

    deinit {
        pollTimer?.invalidate()
    }

    private func startPolling() {
        pollTimer?.invalidate()
        var ticks = 0
        pollTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] timer in
            guard let self = self else {
                timer.invalidate()
                return
            }
            ticks += 1
            self.installNow()
            if ticks >= 40 {
                timer.invalidate()
            }
        }
    }

    private func installNow() {
        self.bridge?.registerPluginInstance(PipsOAuthPlugin())
        if let wv = self.bridge?.webView ?? self.webView {
            PipsOAuthHandler.shared.attach(to: wv, anchorVC: self)
        }
        PipsInstallOAuthBridgeEverywhere(window: self.view.window ?? UIApplication.shared.delegate?.window ?? nil)
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = (scene as? UIWindowScene) else { return }

        if window == nil {
            let win = UIWindow(windowScene: windowScene)
            win.rootViewController = PipsViewController()
            window = win
            win.makeKeyAndVisible()
        }

        for delay in [0.05, 0.3, 0.8, 1.5] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                PipsInstallOAuthBridgeEverywhere(window: self?.window)
            }
        }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        PipsInstallOAuthBridgeEverywhere(window: self.window)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
