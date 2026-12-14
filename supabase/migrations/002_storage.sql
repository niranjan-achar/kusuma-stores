insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('kusuma','kusuma',true,5242880,array['image/webp'])
on conflict (id) do nothing;
-- Public image downloads only. All writes use the server-side Storage service role.
