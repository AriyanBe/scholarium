# Reading workspace

Apply the three workspace migrations to a development database before running these flows. They extend existing tables and add no new tables. Hosted environments require their own reviewed migration deployment.

| Migration                              | Change                                                                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `202611160003_reading_workspace.sql`   | Per-paper reading mode, zero-based PDF page, zoom, fractional full-text scroll, completion, and opt-in recent-history timestamps. The owner-scoped RPC ignores stale writes.       |
| `202611160004_library_restore.sql`     | Transactional authenticated restore. Existing papers, collections, annotations and progress keep their current values. Collection memberships are remapped to the owner’s records. |
| `202611160005_paper_notifications.sql` | Opt-in timestamp, private unread status, and worker-only notification enqueue with publication identifier deduplication.                                                           |

Reading positions and history live in Supabase. Open and recently closed tabs are stored per account on the browser. Theme is a browser-wide appearance preference applied before React hydration. Only one PDF.js renderer is active at a time. A bounded in-memory cache holds up to three PDFs and 100 MB total. An imported document can be reselected after reload to restore its page and highlights.

JSON backups include versioned metadata, collections, memberships, notes, annotations, reading state and selected preferences. Export and restore are capped at 8 MB to bound memory. Preview validates the file and reports matching papers before the user confirms. Preferences are exported for reference. PDFs and credential tables are outside the backup.

## Notification worker

Run `npm run notifications:scan` from a private scheduled job, or run `npm run notifications:scan -- --watch` as a single supervised worker. Watch mode waits between completed scans. Set `NOTIFICATION_SCAN_MINUTES` to an integer between 15 and 1440, with a default of 60. Use the existing backend Supabase URL and secret key and the existing OpenAlex API key where required. No new credential goes to the browser.

The worker uses OpenAlex and checks up to 60 results per subscription, within 14 days and since that subscription and account opt-in. It scans followed authors and journals, saved searches, and topics. The inbox records publication identifiers for deduplication across scans and subscriptions. Provider lag, missing dates and capped result sets can leave gaps. This is an in-app inbox.

## Manual QA

1. In a migrated local environment, enable reading history in Settings. Open two papers, select a PDF page and zoom on one, scroll full text on the other, and switch back and forth. Refresh and verify both positions. Check the Recently Viewed and Continue Reading lists and mark a paper complete.
2. Use arrow keys and Delete on a paper tab, Alt+Shift+Left or Right from the workspace, and browser Back and Forward. Close a tab and reopen it. Confirm tabs and history are distinct and sign in as a second user to check isolation.
3. Switch through Light, Dark, Sepia and System. Refresh each and verify browser controls, contrast and unchanged PDF figures.
4. Focus a PDF and press Ctrl+F or Cmd+F. Search across pages, toggle case, jump between matches, then close the search and verify saved highlights remain. Try an image-only scan.
5. Export RIS, BibTeX and JSON from Library. Preview a backup, import it twice, and verify notes, membership and progress survive without duplicates. Try an invalid manifest and a file above the size limit.
6. With a local test account and opted-in alerts, follow a journal, author and topic, and save a search. Run the worker twice against a fixture provider or a configured development provider. Verify one notification per publication, mark items read, and open a notification into a reader tab.
