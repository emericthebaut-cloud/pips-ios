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
        .package(path: "../CapacitorPlugins/app"),
        .package(path: "../CapacitorPlugins/browser"),
        .package(path: "../CapacitorPlugins/camera"),
        .package(path: "../CapacitorPlugins/push-notifications")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorApp", package: "app"),
                .product(name: "CapacitorBrowser", package: "browser"),
                .product(name: "CapacitorCamera", package: "camera"),
                .product(name: "CapacitorPushNotifications", package: "push-notifications")
            ]
        )
    ]
)
