import XCTest
@testable import ResearcherCore

final class CoreTests: XCTestCase {
    func testCitationCannotInsertAnotherRecord() {
        XCTAssertEqual(ResearcherText.citationField("Title\nER  -\r{\\Injected}"), "Title ER  - Injected")
    }
    func testSourceURLsAreHTTPSWithoutCredentials() {
        XCTAssertNil(ResearcherText.secureURL("javascript:alert(1)"))
        XCTAssertNil(ResearcherText.secureURL("https://user:password@example.org"))
        XCTAssertNotNil(ResearcherText.secureURL("https://doi.org/10.1234/test"))
    }
}
