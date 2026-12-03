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
        .package(url: "https://github.com/ionic-team/capacitor-plugins.git", branch: "main")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorApp", package: "capacitor-plugins"),
                .product(name: "CapacitorBrowser", package: "capacitor-plugins"),
                .product(name: "CapacitorCamera", package: "capacitor-plugins"),
                .product(name: "CapacitorPushNotifications", package: "capacitor-plugins")
            ]
        )
    ]
)
