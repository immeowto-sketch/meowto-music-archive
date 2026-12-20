MEOWTO MUSIC ARCHIVE
====================

Included:
- Email/password sign up and sign in using Supabase Auth
- Home, Music Library, Dashboard, Favorites, Playlists, Voicebanks
- Upload song audio and artwork to Supabase Storage
- Song search, favorites, and bottom audio player
- Pastel kawaii responsive layout

IMPORTANT BEFORE DEPLOYING
1. Open Supabase > Authentication > URL Configuration.
   Add your eventual website URL to Site URL / Redirect URLs after deployment.
2. Confirm public signups are enabled in Supabase Authentication settings.
3. The app uses the existing private buckets:
   - meowto-audio
   - meowto-artwork
4. This first build assumes the storage buckets and RLS policies already exist.
5. Review and test Row Level Security policies before inviting other users.
   In particular, make sure each user's rows are isolated and storage access is
   restricted to the matching auth.uid() folder.
6. The browser config contains only the Supabase publishable key. Never put a
   service_role key or database password in frontend files.

RUN LOCALLY
- Keep all files in one folder.
- Open index.html in a browser for a quick visual preview.
- For full Supabase auth/storage behavior, use a local static server or deploy
  through Cloudflare Pages / GitHub Pages. Do not test only via file://.

DEPLOY WITH CLOUDFLARE PAGES
- Push these files to the root of your GitHub repository.
- In Cloudflare Dashboard, create a Pages project and connect that repository.
- Framework preset: None
- Build command: leave blank
- Build output directory: /
- Deploy, then add the generated pages.dev URL to Supabase Auth URL settings.

This is a starter version. Playlist track management, voicebank artwork,
banner management, editing/deleting songs, and a complete RLS audit are
planned follow-up tasks.

VOICEBANK PROFILE IMAGES
- Run add-voicebank-avatar.sql once in Supabase SQL Editor.
- Uses the existing private meowto-artwork bucket.
- Voicebank images are stored under the signed-in user's own folder.
- Choose image files up to 5 MB.
