# LinkedCat specification

Revision: Draft 1 — not approved

## Objective

Give cat owners a place to connect with other cat
owners, share updates about their cats, and find
cat-related products and services.

## Non-goals

Proposed: No checkout, appointment booking, or
private messaging in the first version.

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

## Unresolved questions

Are text-only updates enough for the first version?
What account registration and owner profile details
are required?

Who supplies listings? Which categories, listing
details, and safety or moderation rules are
required?

## Decisions and approval

Decided: Build from scratch. Connections require a
request and the recipient’s approval or denial;
only approval creates a mutual connection.

Proposed: Text-only updates and discovery-only
listings. Resolve remaining questions before
approval.

Approval: Pending resolution of questions and
review of this revision.
