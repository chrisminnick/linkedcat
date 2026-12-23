# LinkedCat specification

Revision: 2 — approved 2026-12-23
(Revision 1 was Draft 1, not approved. Revision 2 records the decisions of
2026-12-23 and resolves its unresolved questions.)

## Objective

Give cat owners a place to connect with other cat
owners, share updates about their cats, and find
cat-related products and services.

## Platform

Web-only for the first version.

## Non-goals

No checkout, appointment booking, or private
messaging in the first version.

## Requirements

R1: An owner can find another owner’s profile and
request a connection. The recipient can approve or
deny the request. A pending or denied request does
not create a connection; approval creates a mutual
connection. Either owner can later disconnect.
Requests and established connections persist after
signing out and back in.

R2: An owner can publish a text update about their
cat. Connected owners can see that update in their
feed.

R3: An owner can browse and filter cat-related
product and service listings by an agreed category
and open a listing’s details.

## Decisions (2026-12-23)

D1 Updates: Text-only. 1–2,000 characters after
trimming. Whitespace-only or over-limit updates are
rejected with an explanation, and no post is
created. Owners can edit and delete their own
updates.

D2 Accounts: Registration requires email,
password, and display name. Owners sign in with
email and password.

D3 Profiles: Owner name, one or more cat names
(owners may have multiple cats), an optional photo
upload (JPEG, PNG, or WebP, up to 5 MB), and a
location. Location is US-only: a state chosen from
a list and a free-text city.

D4 Finding owners: Search by owner name, cat name,
city, or state; browse a directory by state, then
city; or follow the poster link on a listing.

D5 Listings: Any owner can post listings and edit
or delete their own. Admins can edit or delete any
listing. Fields: name, category, and description
(required); location (state and city) and URL
(optional).

D6 Categories: Top-level categories are Pet
services, Pet products, and Pet questions, seeded
with logical subcategories. Admins can add
categories and subcategories. Filtering by a parent
category includes listings in its subcategories.

D7 Moderation: Updates and listings are checked
by a basic local, rule-based spam checker (for
example: excessive links, banned terms, repeated
text, posting too often). Likely spam is held for
admin moderation, hidden from everyone except the
author and admins. The author sees "pending
review". An admin approves it (published) or
rejects it (deleted).

D8 Admins: The first admin is created by a
command-line seed command. Admins can promote other
owners to admin.

D9 Non-goals confirmed: No checkout, appointment
booking, or private messaging.

D10 Feed: An owner's feed contains their own
updates and their connections' updates, strictly
chronological, newest first. Newly connected owners
see each other's earlier updates. After a
disconnect, the former connection's updates
disappear.

D11 Connections: Connections are two-way. A
requester can cancel a pending request. An owner
can request again after a denial or a disconnect.
Requests to yourself are blocked. A denied
requester sees "not connected". Owners who are
already connected cannot request each other again
unless they disconnect. If A→B and B→A are both
pending and one is approved, the other is revoked.

D12 Platform: Web-only.

D13 Failure cases: Whitespace-only or over-limit
update; connection request to a nonexistent owner,
duplicate request, self-request, or request to an
existing connection; failed sign-in; duplicate
email at sign-up; listing missing a required field;
invalid photo upload; editing or deleting content
you don't own; non-admin attempting an admin
action; no results in listings, search, or
directory.

## Constraints

Build LinkedCat from scratch. Do not assume
existing accounts, profiles, posts, connections, or
listings and don’t require compatibility with the earlier prototype.

## Acceptance scenarios

A1 (R1): Send a connection request and confirm no
connection exists while it is pending. The
recipient approves it; both owners see the mutual
connection after signing out and back in. Either
owner disconnects; neither remains connected.

A2 (R2): After a connection request is approved,
publish a text update; the connected owner
refreshes their feed and sees the same update.

A3 (R3): Filter listings by a category and confirm
matching results show the agreed details.

A4 (R2): Reject an update containing only
whitespace with an explanation; do not create a
post.

A5 (R3): If no listings match a category, show a
clear no-results message and a way to clear the
filter.

A6 (R1): Send a separate connection request and
have the recipient deny it. Confirm neither owner
has a connection, including after signing out and
back in.

Additional acceptance checks A7–A27, covering
D1–D13, are defined in plan.md.

## Resolved questions

Text-only updates are enough for the first version
(D1). Registration and profile details: D2, D3.
Listings are supplied by owners and managed by
admins (D5). Categories (D6), listing details (D5),
and moderation rules (D7) are decided.

Remaining implementation details (N1–N8) are
tracked in plan.md. They do not change the
requirements above.

## Decisions and approval

Decided: Build from scratch. Connections require a
request and the recipient’s approval or denial;
only approval creates a mutual connection.
Decisions D1–D13 above.

Approval: Approved 2026-12-23 (Revision 2).
