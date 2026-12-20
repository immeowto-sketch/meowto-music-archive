-- Meowto Music Archive: replace recursive/self-querying RLS policies.
-- Run once in Supabase > SQL Editor while signed in as project owner.
-- This does not delete user data or Storage files.

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('songs','playlists','playlist_tracks','voicebanks','song_voicebanks','banners')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.songs, public.playlists, public.playlist_tracks,
  public.voicebanks, public.song_voicebanks, public.banners
TO authenticated;

-- Owner-scoped tables: no policy queries its own table, so no RLS recursion.
CREATE POLICY songs_owner_all ON public.songs
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY playlists_owner_all ON public.playlists
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY voicebanks_owner_all ON public.voicebanks
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY banners_owner_all ON public.banners
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Link tables: a user can manage a link only when they own BOTH related records.
CREATE POLICY playlist_tracks_owner_all ON public.playlist_tracks
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.playlists p
            WHERE p.id = playlist_tracks.playlist_id AND p.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.songs s
                WHERE s.id = playlist_tracks.song_id AND s.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.playlists p
            WHERE p.id = playlist_tracks.playlist_id AND p.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.songs s
                WHERE s.id = playlist_tracks.song_id AND s.user_id = auth.uid())
  );

CREATE POLICY song_voicebanks_owner_all ON public.song_voicebanks
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.songs s
            WHERE s.id = song_voicebanks.song_id AND s.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.voicebanks v
                WHERE v.id = song_voicebanks.voicebank_id AND v.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.songs s
            WHERE s.id = song_voicebanks.song_id AND s.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.voicebanks v
                WHERE v.id = song_voicebanks.voicebank_id AND v.user_id = auth.uid())
  );
