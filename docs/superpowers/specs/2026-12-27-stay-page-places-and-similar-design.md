# Stay page: places to visit and similar stays

Status: approved and built. A small change to `/stays/[slug]`.

## Why

A guest who reaches the end of a stay's page has nowhere to go but back. Two new sections keep guests browsing similar stays, and show places to visit nearby.

## Goals and limits

- Guests go on to another stay without starting a new search.
- Every place named is real. No distances, because a property has no map position and the demo stays are invented.
- Not part of this: a map, owners' own places, editing guides on a screen, photos of places.
- It would be a failure if the page got slower, or if a problem with either section stopped the stay itself from showing.

## Approaches for the places

| Way | Trade-off |
|---|---|
| **Town guides (chosen by the client)** | Works now, free, fast. No distances; each new town needs a guide |
| Owners add places | Most personal, but needs the owner editor, which is not built |
| Map service | Automatic with distances, but needs addresses and a paid key |

## What guests see

Below the check-in times, in this order:

```
Places to visit in Wayanad
  Edakkal Caves         Ancient carvings in a hillside rock shelter
  Banasura Sagar Dam    ...
  (5 places; two columns on a computer, one on a phone)

More stays like this                                  <  >
  [photo ♡]  [photo ♡]  [photo ♡]  [photo ♡]
```

### Places to visit

- Each place has its name and one short line. Pressing it opens a Google Maps search for that place in a new tab. Nothing goes to Google before that.
- No opening hours, fees or other facts that go out of date.
- A guide belongs to a town and state. A town without a guide does not show the section.

### More stays like this

- The swipeable row of the home page: photo, heart, name, type and town, live price.
- Up to 8 stays, never the one being viewed. Order: same town; then same type in the same state; then those sharing the most amenities.
- The guest count and dates carry over, to the row and to the page it opens. With dates, only stays with a free room for those guests appear, at the price of that stay.
- The page of a real property never suggests demo stays, because it carries no notice about demo data.
- If nothing matches or the row cannot load, it is left out and the rest of the page works.

## How it is built (builder's calls)

- **Similar stays:** a new address in the stays API, `GET /api/public/stays/:slug/similar`, taking `guests`, `checkIn` and `checkOut`. The API already holds every public stay's town, type and amenities, so it sorts them there and sends only 8. No database change.
- **Prices:** the existing `/api/public/stays/prices`. As everywhere, no price is in the page's HTML.
- **Guides:** a text file read only on the server, so it adds nothing to what browsers download.
- **Size:** the page must stay under 170,000 bytes of compressed JavaScript. It is at 164,490 now, so the row is measured before it is accepted.

## The guides

| Town | Places |
|---|---|
| Wayanad | Edakkal Caves, Banasura Sagar Dam, Pookode Lake, Chembra Peak, Thirunelli Temple |
| Munnar | Eravikulam National Park, Mattupetty Dam, KDHP Tea Museum, Top Station, Attukad Waterfalls |
| Fort Kochi | Chinese fishing nets, St Francis Church, Santa Cruz Cathedral Basilica, Mattancherry Palace, Paradesi Synagogue |
| Varkala | Varkala Cliff, Papanasam Beach, Janardanaswamy Temple, Sivagiri Mutt, Kappil Beach |
| Alappuzha | Alappuzha Beach, Vembanad Lake, Punnamada Lake, Marari Beach, Ambalappuzha Sri Krishna Temple |
| Coorg | Abbey Falls, Raja's Seat, Dubare Elephant Camp, Namdroling Monastery, Talakaveri |
| Puducherry | Promenade Beach, Sri Aurobindo Ashram, Auroville, Basilica of the Sacred Heart of Jesus, Paradise Beach |
| Goa | Palolem Beach, Basilica of Bom Jesus, Fontainhas, Fort Aguada, Dudhsagar Falls |
| Udaipur | City Palace, Lake Pichola, Jagdish Temple, Saheliyon ki Bari, Sajjangarh Monsoon Palace |
| Jaipur | Hawa Mahal, Amber Fort, City Palace, Jantar Mantar, Nahargarh Fort |
| Rishikesh | Triveni Ghat, Parmarth Niketan (Ram Jhula is reported closed for repair), Beatles Ashram, Neer Garh Waterfall, Neelkanth Mahadev Temple |
| Manali | Hadimba Temple, Solang Valley, Old Manali, Vashisht hot springs, Jogini Waterfall |

The one-line descriptions are checked against a reliable source while building.

## Tests that must pass

- The order above, never the stay itself, at most 8, and only published stays.
- With dates, a full stay disappears from the row; the links carry the dates and guests.
- All 12 demo towns have a guide of 5 places; an unknown town shows no section.
- The stay page still opens when the similar stays cannot be loaded.
- No price in the HTML; keyboard use, contrast, touch sizes and page size as on the other pages.
