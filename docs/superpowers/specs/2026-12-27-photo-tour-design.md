# Photo tour: a stay's photos by space

Status: guest page approved on 2026-12-27. The owner screen is the next step and gets its own plan.

## Why

A stay's photos were one plain list. Guests want to see each space (bedrooms, garden, kitchen) with what is in it, and owners will add and arrange those spaces themselves.

## Goals and limits

- Owners name spaces freely. A ready list of names is only a help on their screen, so the database keeps plain text.
- Photos are never cropped on the tour, whatever their shape.
- EasyBook's own colours and fonts. Looking like a copy of Airbnb is a failure, as the stage 1 design says.
- Not in this step: owner login, upload, resizing, reordering.

## Approaches

| Way | Trade-off |
|---|---|
| **Guest page first (chosen by the client)** | Visible soon with demo photos, and fixes the data the owner screen needs |
| Both together | Nothing to see until login, storage and resizing work |
| Owner screen first | Guests would see no change |

**[call]** The tour is a page of its own, `/stays/{slug}/photos`, not a window over the stay page. The phone's Back button then returns to the stay, and the page can be linked to.

## What guests see

- A photo on the stay page opens the tour at that photo. "See all photos" opens it at the top. Back keeps dates and guests.
- Small photos at the top jump to each space. They are left out when there is only one group.
- Each space has its name, a line of details, and its photos: one large, then two side by side, and so on.
- Photos without a space come last under "Additional photos". Spaces without photos are not shown.
- Share sends the stay's address. Save works as on the stay page.

## Data

- `photo_spaces`: `name` (1 to 60 characters), `details` (up to 200), `position`. Tenant rules as for `property_photos`.
- `property_photos.space_id` is optional. Deleting a space keeps its photos and leaves them without one.
- `StayDetail.spaces` lists each space with the positions of its photos in `photos`.
- Lists of stays send at most 5 photos for each stay.

## For the owner screen

- It extends Part 3 Task 2 (upload and resizing) and lives in the owner panel of Part 2.
- Moving a photo between spaces changes `space_id`; order within a space follows the photo's `position`.
