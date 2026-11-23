import XCTest
@testable import ScholariumCore

final class CoreTests: XCTestCase {
    func testCitationCannotInsertAnotherRecord() {
        XCTAssertEqual(ScholariumText.citationField("Title\nER  -\r{\\Injected}"), "Title ER  - Injected")
    }
    func testSourceURLsAreHTTPSWithoutCredentials() {
        XCTAssertNil(ScholariumText.secureURL("javascript:alert(1)"))
        XCTAssertNil(ScholariumText.secureURL("https://user:password@example.org"))
        XCTAssertNotNil(ScholariumText.secureURL("https://doi.org/10.1234/test"))
    }
}
