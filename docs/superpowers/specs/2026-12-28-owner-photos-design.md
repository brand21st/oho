# Owner photo screen

Status: approved by the client on 28 December 2026. Second half of `2026-12-27-photo-tour-design.md`; the guest page is built.

**[client]** = the client asked for this. **[call]** = chosen by the designer and can be changed.

## Why

**[client]** Owners add their own photos, sorted by space, and guests see them as in the photo tour. Small hotels do this on a phone, often on a slow connection.

It works if an owner can turn 20 phone photos into a tidy tour in one sitting. It fails if a photo is lost without a word, a photo shows where it was taken, or one hotel can touch another's photos.

## Where it lives

**Photos** in the owner app (`apps/console`, `/app/[propertyId]/photos`), after Rooms & prices. Owners and managers can open it, with the existing `property.edit` permission. The login and menu come from dashboards step 1; this screen does not make its own.

```
Photos                                      [See it as a guest]
Main photos: shown first, and on search cards      (3 of 5)
[ 1 ] [ 2 ] [ 3 ] [ + ] [ + ]

[+ Add photos]  [+ Add space]

Living room   Sofa bed · TV                 [Edit] [Up] [Down]
[photo] [photo] [photo] [+ Add photos]
Bedroom       King bed                      [Edit] [Up] [Down]
[photo] [adding 60%] [failed: Try again]
Not in a space yet
[photo]
```

## What owners can do

- **Spaces:** pick a name from a ready list or type one, add a short line of details, rename, reorder, delete. Deleting a space keeps its photos.
- **Photos:** add many at once into a space, describe, move to another space, reorder, delete.
- **Main photos:** choose up to 5, in order. They come first on the stay page and on search cards. **[call]** With none chosen, EasyBook takes the first photo of each space in turn.
- Dragging is a shortcut. Every move also has buttons, so it works on phones and by keyboard.

## Rules

- JPG, PNG or WebP up to 15 MB and 50 megapixels. iPhones convert their own photos when asked for these types. A HEIC file from a computer is refused with "Please upload a JPG, PNG or WebP photo".
- At most 100 photos and 30 spaces for each property.
- Each photo is turned upright, shrunk to at most 2400 px, and saved again without location or camera details. The original is deleted.
- **[call]** Changes show to guests at once, with no Save button and no new approval. A photo still being prepared is never shown to guests.
- **[call]** A published property keeps at least one photo.
- **[call]** A photo without a description is read aloud as "{space} at {property}". The screen suggests adding one but never blocks.
- Two people arranging at once: the second is told "Photos changed on another device" and sees the newest arrangement. Nothing is lost.

## Approaches

| Choice | Picked | Why not the other |
|---|---|---|
| Sending the file | Straight from the phone to storage with a short-lived link, as Part 3 decided | Through the API, large files would hold up bookings |
| Sizes | **[call]** One clean 2400 px copy. The website already makes the smaller sizes | Part 3's eight files for each photo use more storage and would change every page that shows photos |
| Storage | Supabase Storage when deployed, a folder on this computer until then | Requiring Supabase now would block local work and tests |

This replaces Part 3 Task 2. Part 3's gallery uses these photos, and adds its own "used on your website" check when it is built.

## Not included

Cropping, filters, video, automatic sorting, and photos of single room types.

## Needed from the client

A Supabase project with a storage area, before the first deployment. Not needed to build this.
