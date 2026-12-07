import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = (scene as? UIWindowScene) else { return }

        if window == nil {
            let win = UIWindow(windowScene: windowScene)
            let storyboard = UIStoryboard(name: "Main", bundle: nil)
            let rootVC = storyboard.instantiateInitialViewController()
            win.rootViewController = rootVC
            window = win
            win.makeKeyAndVisible()
            registerOAuthPlugin(on: rootVC)
        } else {
            registerOAuthPlugin(on: window?.rootViewController)
        }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        registerOAuthPlugin(on: window?.rootViewController)
    }

    private func registerOAuthPlugin(on rootVC: UIViewController?) {
        let bridgeVC = (rootVC as? CAPBridgeViewController)
            ?? ((rootVC as? UINavigationController)?.topViewController as? CAPBridgeViewController)
        guard let capVC = bridgeVC else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
            capVC.bridge?.registerPluginType(PipsOAuthPlugin.self)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
