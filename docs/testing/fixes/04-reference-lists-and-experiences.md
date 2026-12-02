# Phase 4 — Connect Reference Lists and Experiences

**Findings** · QA-006, QA-007

## Reference Lists

The Settings screens show working-looking controls, but the web adapters and server routes only read lists. The adapter also fills in the usage flag with a fixed value.

1. Reuse the existing Settings hooks and repository contracts. Connect add, edit, and deactivate for the reference lists and outlet controls already exposed on this screen. Follow the existing Settings write pattern for request validation, access checks, and audit entries.
2. Verify where each kind of entry is used, including bank and outlet references, before computing its usage flag. Return usage from the server. Preserve keys used by historical records. Reject deletion while references exist and allow authorized staff to deactivate an in-use entry. Keep deletion unavailable where usage cannot be determined safely.
3. Return the saved record and refresh the relevant Settings lists and selectors so the new state is immediately visible.

**Acceptance:** Authorized staff can add, edit, and deactivate an entry. An in-use entry cannot be deleted through the screen or the server route. Historical records can still display inactive entries, while new selections use active entries. Unauthorized writes make no changes.

## Experiences

The editor cannot save because the web adapter only reads. The public site also reads a fixed list, so connecting writes alone would leave publishing ineffective.

1. Wire the current editor to authorized create, edit, publish, and archive operations. Validate the existing form fields, check for duplicate or reserved page slugs, and record changes in the audit log. Preserve the established routes for standard experiences.
2. Give the public experience listing and detail page the same source for published content. Expose only the public fields. Refresh cached public results on publication or archive so the site reflects the saved state.

**Acceptance:** An authorized editor can save an unpublished experience, publish it, and archive it. Before publication and after archive, the public listing and direct detail address cannot disclose its content. Publication makes the saved listing and detail visible. Verify duplicate slug messages, unauthorized writes, and existing standard pages. The separate HTTP status finding for unknown experience addresses is QA-002.
