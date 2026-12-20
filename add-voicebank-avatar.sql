-- Meowto Music Archive: add optional profile image path for voicebanks.
-- Safe to run more than once. Does not delete or modify existing voicebank data.
ALTER TABLE public.voicebanks
ADD COLUMN IF NOT EXISTS avatar_path text;
