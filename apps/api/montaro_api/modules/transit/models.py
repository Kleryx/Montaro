"""Collections and constants of the transit module (read by the importer and, later, the API)."""

TRANSIT_STATIONS = "transit_stations"
TRANSIT_TRIPS = "transit_trips"
TRAIL_TRANSIT = "trail_transit"

END_KINDS = ("start", "end")
#: Largest straight-line distance between a trail end and a matched station.
MAX_STATION_DISTANCE_M = 3000
#: Name similarity (rapidfuzz `token_set_ratio`, 0-100) from which a station matches a POI.
MATCH_THRESHOLD = 90
