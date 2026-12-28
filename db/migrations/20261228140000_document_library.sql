-- Additive library metadata. Never changes a signing status or removes a file.
CREATE TABLE public.library_folders (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  UNIQUE (id, user_id)
);
CREATE UNIQUE INDEX library_folder_name ON public.library_folders(user_id, lower(name));
ALTER TABLE public.envelopes
  ADD COLUMN library_state text NOT NULL DEFAULT 'active' CHECK (library_state IN ('active','archive','trash')),
  ADD COLUMN favorite boolean NOT NULL DEFAULT false,
  ADD COLUMN folder_id text,
  ADD COLUMN library_description text NOT NULL DEFAULT '',
  ADD COLUMN library_location text NOT NULL DEFAULT '',
  ADD CONSTRAINT envelope_library_folder FOREIGN KEY (folder_id,user_id) REFERENCES public.library_folders(id,user_id),
  ADD CONSTRAINT envelope_trash_drafts_only CHECK (library_state <> 'trash' OR status = 'draft');
ALTER TABLE public.templates
  ADD COLUMN library_state text NOT NULL DEFAULT 'active' CHECK (library_state IN ('active','archive','trash')),
  ADD COLUMN favorite boolean NOT NULL DEFAULT false,
  ADD COLUMN folder_id text,
  ADD CONSTRAINT template_library_folder FOREIGN KEY (folder_id,user_id) REFERENCES public.library_folders(id,user_id);
CREATE INDEX envelope_library_state ON public.envelopes(user_id,library_state,created_at DESC);
CREATE INDEX template_library_state ON public.templates(user_id,library_state,created_at DESC);
