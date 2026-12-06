# Project memory

## Product intent & audience

- Mobile-first PWA connecting backgammon players for real-life meetups via a dating-app-style interface.
- Core features: swipe discovery feed, flash table alerts, direct messaging, partner venues, subscription paywall.
- Packaged as a native iOS app via Capacitor; also functions as a web PWA.

## Brand personality & voice

- User-facing communication is in French (user writes in French).
- Tone: modern, energetic, community-oriented — backgammon meetups framed as social discovery.

## Visual design & UX direction

- Dating-app aesthetic applied to player discovery: swipe-feed cards, flash alerts, chat UI.
- Built with JSX + Tailwind CSS classes, Lucide React icons, React hooks.
- Project imports use `@/` path alias (maps to `src/`); deep relative paths are avoided.

## Decisions, constraints & rationale

- **Apple Sign In**: switched to universal OAuth redirect only (same method as Google). Native Capacitor Apple Sign In plugin was removed from the auth flow because its dynamic import fails silently when the SPM package isn't compiled into the Xcode project, giving no error feedback. OAuth redirect works universally because Capacitor intercepts `capacitor://localhost` natively.
- **Auth flow**: Supabase handles OAuth; `onAuthSuccess` callback in App.tsx manages session refresh after redirect for Google and email auth (no longer needed for Apple since full redirect is used).
- **Supabase dashboard requirement**: `capacitor://localhost` must be registered under Authentication > URL Configuration > Redirect URLs for native iOS OAuth to return to the app instead of staying in Safari.
- **Native rebuild needed**: web file changes must be re-packaged and rebuilt via Xcode for iOS changes to take effect (hot-reload of web assets alone is insufficient).
- **Apple config in Supabase**: if OAuth still fails after redirect fix, the issue is likely Supabase-side Apple configuration (Service ID, Team ID, Key ID, private key).

## Open questions & assumptions

- Whether `capacitor://localhost` has actually been added to Supabase redirect URLs (user-side dashboard action required, not code-controllable).
- Whether Apple Sign In credentials in Supabase are correctly configured (Service ID vs App ID, key validity).
- SPM Package.swift still contains the Apple Sign In plugin for potential future native use, but it is currently unused in the auth code path.
- Subscription paywall provider/integration not yet discussed.