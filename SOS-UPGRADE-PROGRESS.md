# SOS-SignNow enterprise upgrade
## Stage 1 — document library (deployed)
- Recoverable Trash for drafts and templates; restore without losing fields or original PDFs.
- Archive and favorites; private owner folders, folder moves, rename, folder cleanup (contents become Unfiled).
- Selection, atomic bulk actions, ZIP downloads, document description/location, date filtering.
- Server-side ownership enforcement, atomic changes, Trash exclusions and protection of in-flight and completed records.
- Permanent deletion remains subject to existing retention/admin controls; no ordinary Trash purge.
- Further refinement: nested folders, comprehensive owner/source-template filters, and provenance for older documents.
## Stage 2 — editor
- Precision position/size, matching, alignment, signer/approver roles and ordering.
- Equal horizontal/vertical spacing, optional nearby-field and grid snapping, selection-preserving undo/redo.
- Direct page jump available even while a field is selected; lazy thumbnails release offscreen canvas allocations.
- Document Properties shows source filename, owner, dates, folder, pages, recipients and fields in addition to editable description/location.
## Stage 3 — assistant
- Direct saved-name automation updates only populated fields, including linked occurrences.
- Local PDF/DOCX resume extraction updates conservative candidate matches; missing/ambiguous fields remain unchanged. New employment dates, pay, job location and terms require explicit entry. Optional reference sharing with the existing AI integration requires a deliberate opt-in.
- Scanned PDF OCR and unrestricted employment-history parsing are not implemented.
## Stage 4 — verification
- Full unit suite, lint and type checks, production build passed. Synthetic library browser and four focused library database tests passed.
- Reminder integration suite passed with the expected HTTPS test URL.
- Live SMTP invitation and completion test must use an authenticated administrator session and authorized test signer. Inbox confirmation requires access or user participation; no live delivery has been claimed.
- Synthetic browser verification: 1, 15, 25, 50 and 100 pages all passed actual page rendering, save, reopen, and review. 50 and 100 pages also passed rapid jumps, zoom, linked values/field history where applicable, and two recipients. At 100 pages the initial editor rendered in 3.273 s and jumping to page 100 rendered in 0.220 s; four thumbnail canvases were allocated. Local PDF and DOCX resume updates and Undo/Redo passed with zero assistant API requests. These timings are local synthetic measurements, not production SLA guarantees.
- Full suite: 815 unit tests passed; typecheck and build passed; ESLint had zero errors and ten existing warnings. Broader database test results are tracked separately.
