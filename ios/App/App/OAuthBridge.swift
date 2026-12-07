import Foundation
import UIKit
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
        guard let urlString = call.getString("url"),
              let url = URL(string: urlString) else {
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
            if !session.start() {
                call.reject("Impossible de demarrer ASWebAuthenticationSession")
            }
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

class PipsViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PipsOAuthPlugin())
    }
}
