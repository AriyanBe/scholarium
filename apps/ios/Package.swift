// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "ResearcherCore", platforms: [.macOS(.v13), .iOS("18.0")], products: [.library(name: "ResearcherCore", targets: ["ResearcherCore"])], targets: [
    .target(name: "ResearcherCore", path: "Researcher", sources: ["Core.swift"]),
    .testTarget(name: "ResearcherCoreTests", dependencies: ["ResearcherCore"], path: "Tests")
])
