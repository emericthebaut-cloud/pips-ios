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
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "8.5.3"),
        .package(url: "https://github.com/ionic-team/capacitor-camera.git", from: "7.0.0"),
        .package(url: "https://github.com/ionic-team/capacitor-geolocation.git", from: "7.0.0"),
        .package(url: "https://github.com/ionic-team/capacitor-push-notifications.git", from: "7.0.0"),
        .package(url: "https://github.com/capawesome-team/capacitor-apple-sign-in.git", from: "7.0.0")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorCamera", package: "capacitor-camera"),
                .product(name: "CapacitorGeolocation", package: "capacitor-geolocation"),
                .product(name: "CapacitorPushNotifications", package: "capacitor-push-notifications"),
                .product(name: "CapawesomeCapacitorAppleSignIn", package: "capacitor-apple-sign-in")
            ]
        )
    ]
)
