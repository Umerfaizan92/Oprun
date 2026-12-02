# FE01B-O2 — owner-controlled subscriber accents

The existing scoped preview renderer is preserved. The shared branding write accepts owner, admin and super_admin. The loader restores defaults after loading, and the authorised settings UI does not yet save an accent. Owner approval of the visual direction does not change server permissions.

A separately authorised package should define which owner can delegate colour modification, then enforce the resulting policy in a tenant-scoped server command using the active organisation from authenticated membership. Preserve existing logo and unrelated branding permissions. Validate the accent on server input, apply semantic contrast checks for both themes, and select the approved default when a colour cannot be applied accessibly. Use the current per-tenant configuration store after an exact schema review. No browser storage is needed.

Verify save and reload in both themes, an owner switch between two businesses with different accents, late responses after a workspace change, expired/revoked membership and unauthorised direct writes. Clear tenant-specific style before repaint. Oprun Central and anonymous surfaces must remain on the platform theme. Record author, scope and outcome through established audit practice. FE01B-O2 remains open.
