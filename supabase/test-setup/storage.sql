-- CIVSail test database: storage setup. Run AFTER schema.sql.
-- Files are stored as <document type>/<user id>/<filename>, so the second
-- folder must match the signed-in user. Each user can reach only their own files.

INSERT INTO storage.buckets (id, name, public) VALUES
  ('documents', 'documents', false),
  ('leave-chits', 'leave-chits', false),
  ('travel-claims', 'travel-claims', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users can read own documents" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[2] = auth.uid()::text);

CREATE POLICY "Users can upload own documents" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[2] = auth.uid()::text);

-- The app uploads with upsert, so replacing an existing file needs UPDATE.
CREATE POLICY "Users can update own documents" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[2] = auth.uid()::text)
  WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[2] = auth.uid()::text);

CREATE POLICY "Users can delete own documents" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[2] = auth.uid()::text);
