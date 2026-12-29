-- Existing folders remain at the root. A parent must belong to the same owner.
ALTER TABLE public.library_folders
  ADD COLUMN parent_id text,
  ADD CONSTRAINT library_folder_not_self CHECK (parent_id <> id),
  ADD CONSTRAINT library_folder_parent FOREIGN KEY (parent_id,user_id)
    REFERENCES public.library_folders(id,user_id);
CREATE INDEX library_folder_children ON public.library_folders(user_id,parent_id);
