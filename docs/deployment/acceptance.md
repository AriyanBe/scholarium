# Release acceptance checklist

Every item requires actual test evidence. Unchecked means not verified, not assumed broken or working.

- [ ] A: On a signed device build, Apple sign-in → email/account validation → onboarding → follow Nature Genetics → feed → abstract → save to collection; verify a second device sees the collection.
- [ ] B: Personal login → approved institution → authorized browser flow → entitled paper. Confirm no university password reaches Researcher and changing affiliations leaves personal identity intact.
- [ ] C: Scoped Zotero key → collection list → save reference → independently inspect the actual Zotero item → duplicate DOI behavior → revoked key/error path → disconnect. Test conditional updates returning 412.
- [ ] D: Two discoverable accounts → request → recipient acceptance → private message/DOI → recipient access route. Third account cannot read. Blocking disables access. Report reaches an operator.
- [ ] E: Authorized PDF import → airplane mode → read/highlight/note → restart → verify persistence. Reconnect → cross-device annotation sync (not implemented yet, blocks full flow).
- [ ] F: Tetrahymena comparative genomics → recent/OA filters → real abstract → save → RIS/BibTeX export; verify references in a citation manager.
- [ ] Account recovery link establishes a recovery session, password update works, export is complete, fresh login is required for deletion, and deletion revokes Apple tokens and purges local caches.
- [ ] API provider timeout, 429, malformed payload, missing abstract, missing DOI, partial date, retraction, correction, preprint and mixed XML formatting regressions.
- [ ] Accessibility: VoiceOver labels and order, 200%+ text scaling, 44-point controls, iPad keyboard, portrait/landscape, contrast, reduced motion.
- [ ] Offline conflict: edit same note on two devices, reject stale update, display both versions, resolve explicitly, preserve collection row IDs.
- [ ] Security review: real Supabase Auth/PostgREST/RLS, secret scan, dependency audit, operational rate limits and logs, backups, report handling and encryption-key rotation.
- [ ] Approved privacy policy, terms, support address, data retention, publisher/source licenses and App Store privacy answers.
- [ ] Instrumented UI tests, startup/scroll performance measurement, crash reporting opt-in, push quiet hours and universal-link routing.

## App Store copy draft

Name: Researcher

Subtitle: A home for your curiosity

Description (do not publish until features are verified): Discover scientific literature, read available abstracts and authorized PDFs, organize a personal library, and exchange research with trusted connections. Researcher keeps original sources visible and your library private. Discovery belongs to everyone.

Screenshots must be captured from the actual signed app. The website's labeled design preview is not an App Store screenshot and must not be presented as one.
