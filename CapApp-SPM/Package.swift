// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "7.6.10"),
        .package(url: "https://github.com/ionic-team/capacitor-app.git", from: "7.0.0"),
        .package(url: "https://github.com/ionic-team/capacitor-browser.git", from: "7.0.0"),
        .package(url: "https://github.com/ionic-team/capacitor-camera.git", from: "7.0.0"),
        .package(url: "https://github.com/ionic-team/capacitor-push-notifications.git", from: "7.0.0")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorApp", package: "capacitor-app"),
                .product(name: "CapacitorBrowser", package: "capacitor-browser"),
                .product(name: "CapacitorCamera", package: "capacitor-camera"),
                .product(name: "CapacitorPushNotifications", package: "capacitor-push-notifications")
            ]
        )
    ]
)
