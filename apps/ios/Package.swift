// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "ScholariumCore", platforms: [.macOS(.v13), .iOS("18.0")], products: [.library(name: "ScholariumCore", targets: ["ScholariumCore"])], targets: [
    .target(name: "ScholariumCore", path: "Scholarium", sources: ["Core.swift"]),
    .testTarget(name: "ScholariumCoreTests", dependencies: ["ScholariumCore"], path: "Tests")
])
