import Foundation

/// Decides whether opening a note for editing should use the synced note or a
/// saved phone draft.
///
/// Every phone save stores a `memo:<id>` draft whose `expectedRevision` is the
/// revision the edit was based on. Those drafts outlive a successful upload, so
/// without this check an old phone draft would replace a newer version saved on
/// another device. Rules:
/// - No draft, or a draft with the same content as the note → use the note.
/// - Draft based on the note's current revision → it holds local edits on top
///   of the newest version → use the draft.
/// - Draft based on an older revision and nothing is waiting to upload → its
///   edits were already uploaded (or abandoned) and the note is newer → use the
///   note and drop the draft.
/// - Draft based on an older revision while an upload is still pending → both
///   sides changed. Keep the local edits and their old base revision so the
///   upload is rejected as a conflict and the conflict screen resolves it
///   (nothing is silently overwritten).
enum MemoDraftResolution: Equatable {
    case useMemo(clearDraft: Bool)
    case useDraft
    case conflict

    static func resolve(
        memoRevision: Int,
        memoMarkdown: String,
        draftExpectedRevision: Int?,
        draftMarkdown: String,
        hasPendingUpload: Bool
    ) -> MemoDraftResolution {
        let draftBody = draftMarkdown.trimmingCharacters(in: .whitespacesAndNewlines)
        let memoBody = memoMarkdown.trimmingCharacters(in: .whitespacesAndNewlines)
        // An empty draft must never wipe a note that has content.
        if draftBody.isEmpty && !memoBody.isEmpty {
            return .useMemo(clearDraft: !hasPendingUpload)
        }
        if draftBody == memoBody {
            return .useMemo(clearDraft: !hasPendingUpload)
        }
        guard let base = draftExpectedRevision else {
            // Drafts from older app versions carry no base revision.
            return hasPendingUpload ? .useDraft : .useMemo(clearDraft: true)
        }
        if base >= memoRevision {
            return .useDraft
        }
        return hasPendingUpload ? .conflict : .useMemo(clearDraft: true)
    }
}
