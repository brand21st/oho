# Photo storage

Owners' photos are files in Supabase Storage. During local work they are in `.data/photos`, and nothing below is needed.

## Set up once for each Supabase project

Create two buckets. The names must be exactly these.

| Bucket | Public | Largest file | Allowed types | Holds |
|---|---|---|---|---|
| `uploads` | No | 15 MB | `image/jpeg`, `image/png`, `image/webp` | Originals, until they are prepared. They can show where a photo was taken. |
| `photos` | Yes | 15 MB | `image/webp` | The prepared photos guests see |

Add no access policies. Only the API and the worker use the buckets, with the secret key. Phones upload with a one-time link.

## Settings

| Setting | Where | Value |
|---|---|---|
| `PHOTO_STORE` | API, worker | `supabase`, which is also the default in production |
| `SUPABASE_URL` | API, worker | `https://PROJECT.supabase.co` |
| `SUPABASE_SERVICE_KEY` | API, worker | A secret key (`sb_secret_…`). It opens everything in the project, so never give it to a website. |
| `MEDIA_URL` | Websites | `https://PROJECT.supabase.co/storage/v1/object/public` |

## Check on a test project before going live

This has only been tested against a stand-in for Supabase, so check each line on a real project:

1. Add a photo in the owner app. It becomes ready within a few seconds.
2. `uploads` is empty again, and `photos` has one new file.
3. The photo shows on the stay page, and its address starts with `/media/photos/`.
4. `MEDIA_URL` followed by `/uploads/` and any name does not open a file.
5. A file over 15 MB sent straight to an upload link is refused.
6. Delete the photo in the owner app. Its file leaves `photos`.

Upload links last two hours on Supabase and 10 minutes locally. Uploads that never finish are cleared every night at 3:20 India time.
