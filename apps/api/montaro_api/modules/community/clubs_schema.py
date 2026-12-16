"""Names of the collections the clubs left behind (#1338, removed in #1376).

Clubs were taken out of the community: no route, validator, index, export or account deletion
touches these collections any more, and no data was deleted. `groups.service.delete_group` still
imports the names to clear what hangs from a club document, so they stay here.
"""

TOPICS = "community_club_topics"
TOPIC_COMMENTS = "community_club_comments"
CLUB_EVENTS = "community_club_events"
CLUB_EVENT_RSVPS = "community_club_event_rsvps"
