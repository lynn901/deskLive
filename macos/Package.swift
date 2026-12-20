// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "DeskLive",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "DeskLiveCore",
            targets: ["DeskLiveCore"]
        ),
        .executable(
            name: "DeskLiveApp",
            targets: ["DeskLiveApp"]
        )
    ],
    targets: [
        .target(
            name: "DeskLiveCore",
            path: "Sources/DeskLiveCore"
        ),
        .executableTarget(
            name: "DeskLiveApp",
            dependencies: ["DeskLiveCore"],
            path: "Sources/DeskLiveApp"
        ),
        .testTarget(
            name: "DeskLiveCoreTests",
            dependencies: ["DeskLiveCore"],
            path: "Tests/DeskLiveCoreTests"
        )
    ]
)
