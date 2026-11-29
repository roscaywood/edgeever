import XCTest
@testable import EdgeEver

final class MemoDraftResolutionTests: XCTestCase {
    func testStaleDraftAfterUploadIsDroppedForNewerVersionFromAnotherDevice() {
        // Phone edited revision 3, uploaded (→4); the computer then saved 5.
        let result = MemoDraftResolution.resolve(
            memoRevision: 5, memoMarkdown: "newer from computer",
            draftExpectedRevision: 3, draftMarkdown: "old phone edit",
            hasPendingUpload: false
        )
        XCTAssertEqual(result, .useMemo(clearDraft: true))
    }

    func testUnsentEditsOnTheNewestVersionAreKept() {
        let result = MemoDraftResolution.resolve(
            memoRevision: 5, memoMarkdown: "server",
            draftExpectedRevision: 5, draftMarkdown: "server + offline typing",
            hasPendingUpload: true
        )
        XCTAssertEqual(result, .useDraft)
    }

    func testBothSidesChangedIsAConflictNotASilentOverwrite() {
        let result = MemoDraftResolution.resolve(
            memoRevision: 6, memoMarkdown: "computer edit",
            draftExpectedRevision: 4, draftMarkdown: "offline phone edit",
            hasPendingUpload: true
        )
        XCTAssertEqual(result, .conflict)
    }

    func testIdenticalOrEmptyDraftsNeverReplaceTheNote() {
        XCTAssertEqual(
            MemoDraftResolution.resolve(memoRevision: 2, memoMarkdown: "same", draftExpectedRevision: 1, draftMarkdown: " same ", hasPendingUpload: false),
            .useMemo(clearDraft: true)
        )
        XCTAssertEqual(
            MemoDraftResolution.resolve(memoRevision: 2, memoMarkdown: "body", draftExpectedRevision: 2, draftMarkdown: "  ", hasPendingUpload: true),
            .useMemo(clearDraft: false)
        )
    }

    func testLegacyDraftsWithoutABaseRevision() {
        XCTAssertEqual(
            MemoDraftResolution.resolve(memoRevision: 2, memoMarkdown: "note", draftExpectedRevision: nil, draftMarkdown: "old", hasPendingUpload: false),
            .useMemo(clearDraft: true)
        )
        XCTAssertEqual(
            MemoDraftResolution.resolve(memoRevision: 2, memoMarkdown: "note", draftExpectedRevision: nil, draftMarkdown: "unsent", hasPendingUpload: true),
            .useDraft
        )
    }
}
